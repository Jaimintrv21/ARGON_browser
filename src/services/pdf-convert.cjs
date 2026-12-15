const { parentPort, workerData } = require("node:worker_threads");
const fs = require("node:fs");
const path = require("node:path");
const canvas = require("@napi-rs/canvas");
const { Document, Packer, Paragraph, HeadingLevel, Table, TableCell, TableRow,
  TextRun, ExternalHyperlink, ImageRun } = require("docx");

function lines(items) {
  const result = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const x = item.transform[4], y = item.transform[5];
    let line = result.at(-1);
    if (!line || Math.abs(line.y - y) > 3) {
      line = {y, height:item.height, cells:[""], right:x};
      result.push(line);
    }
    if (x - line.right > 24) line.cells.push("");
    const i = line.cells.length - 1;
    if (line.cells[i] && x - line.right > 1) line.cells[i] += " ";
    line.cells[i] += item.str;
    line.right = x + item.width;
  }
  return result;
}

function paragraphs(rows) {
  const sizes = rows.map(r => r.height).sort((a,b) => a-b);
  const normal = sizes[Math.floor((sizes.length-1)/2)] || 12;
  const out = [];
  for (let i=0; i<rows.length; i++) {
    const row = rows[i];
    if (row.cells.length > 1 && rows[i+1]?.cells.length === row.cells.length) {
      const table = [];
      do {
        table.push(new TableRow({children:rows[i].cells.map(text =>
          new TableCell({children:[new Paragraph(text)]}))}));
        i++;
      } while (rows[i]?.cells.length === row.cells.length);
      i--;
      out.push(new Table({rows:table}));
      continue;
    }
    const text = row.cells.join("  ").trim();
    const bullet = /^[•▪◦]\s*/u;
    out.push(new Paragraph({text:text.replace(bullet,""),
      bullet:bullet.test(text) ? {level:0} : undefined,
      heading:row.height > normal * 1.3 ? HeadingLevel.HEADING_2 : undefined}));
  }
  return out;
}

async function convert({file,password,ocr,word}) {
  if ((await fs.promises.stat(file)).size > 100 * 1024 * 1024) throw Error("SIZE");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const base = path.dirname(require.resolve("pdfjs-dist/package.json"));
  const task = pdfjs.getDocument({data:new Uint8Array(await fs.promises.readFile(file)),
    password, isEvalSupported:false, useSystemFonts:false, maxImageSize:16000000,
    standardFontDataUrl:path.join(base,"standard_fonts")+path.sep,
    cMapUrl:path.join(base,"cmaps")+path.sep, cMapPacked:true});
  let reader;
  const pages = [], children = [];
  let imageBytes = 0, chars = 0;
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 500) throw Error("SIZE");
    // Count once per page, retaining only the strings needed for frequency checks.
    const repeatedLines = new Map();
    const key = str => str.trim().replace(/\s+/g, " ").toLowerCase();
    let scannedChars = 0;
    if (pdf.numPages > 1) for (let n=1; n<=pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      try {
        const unique = new Set();
        for (const row of lines((await page.getTextContent()).items)) {
          const label = key(row.cells.join(" "));
          scannedChars += label.length + 1;
          if (scannedChars > 4000000) throw Error("SIZE");
          if (label) unique.add(label);
        }
        for (const label of unique) repeatedLines.set(label, (repeatedLines.get(label)||0)+1);
      } finally { page.cleanup(); }
    }
    const repeated = str => (repeatedLines.get(key(str)) || 0) >= Math.max(2, pdf.numPages / 2);
    for (let n=1;n<=pdf.numPages;n++) {
      parentPort.postMessage({page:n,total:pdf.numPages});
      const page = await pdf.getPage(n);
      try {
        const rows = lines((await page.getTextContent()).items);
        let text = rows.map(r=>r.cells.join("\t")).join("\n");
        const body = rows.filter(row => !repeated(row.cells.join(" "))).map(row => row.cells.join(" ")).join(" ");
        const sparse = body.trim().length < 40;
        const ops = (word || sparse) && await page.getOperatorList();
        const imageOp = op => op === pdfjs.OPS.paintImageXObject || op === pdfjs.OPS.paintInlineImageXObject;
        const pictures = word && ops.fnArray.some(imageOp);
        const scan = sparse && ops.fnArray.some((op,i) => {
          if (!imageOp(op)) return false;
          const [obj,w,h] = ops.argsArray[i];
          return (w || obj.width) * (h || obj.height) >= 200000;
        });
        if (scan) text = "";
        if (!text && !ocr) throw Error("SCAN");
        if (word && n>1) children.push(new Paragraph({pageBreakBefore:true}));
        if (word && text) children.push(...paragraphs(rows));
        if (!text || pictures) {
          const v = page.getViewport({scale:1});
          const viewport = page.getViewport({scale:(text ? 1000 : 2000)/Math.max(v.width,v.height)});
          const surface = canvas.createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
          await page.render({canvasContext:surface.getContext("2d"),viewport}).promise;
          if (!text) {
            if (!reader) {
              const languages = ["eng","hin","guj"];
              const dataDir = fs.mkdtempSync(path.join(require("node:os").tmpdir(),"argon-ocr-"));
              try {
                for (const code of languages) {
                  const name = code+".traineddata.gz";
                  const source = path.join(require("@tesseract.js-data/"+code).langPath, "..","4.0.0_best_int",name);
                  fs.copyFileSync(source,path.join(dataDir,name));
                }
                reader = await require("tesseract.js").createWorker(languages,1,{langPath:dataDir,cacheMethod:"none"});
              } finally { fs.rmSync(dataDir,{recursive:true,force:true}); }
            }
            text = (await reader.recognize(surface.toBuffer("image/png"))).data.text.split(/\r?\n/).filter(line => !repeated(line)).join("\n").trim();
            if (word) children.push(...text.split("\n").map(line=>new Paragraph(line)));
          }
          // Keep a visual reference for artwork and scans, separate from editable text.
          if (word) {
            const data = surface.toBuffer("image/jpeg",80);
            imageBytes += data.length;
            if (imageBytes > 64000000) throw Error("SIZE");
            const ratio = Math.min(530/viewport.width,650/viewport.height);
            children.push(new Paragraph({children:[new ImageRun({type:"jpg",data,
              transformation:{width:Math.round(viewport.width*ratio),height:Math.round(viewport.height*ratio)}})]}));
          }
        }
        if (word) for (const link of await page.getAnnotations()) {
          if (link.subtype === "Link" && /^https?:\/\//i.test(link.url || "")) {
            children.push(new Paragraph({children:[new ExternalHyperlink({link:link.url,
              children:[new TextRun({text:link.url,style:"Hyperlink"})]})]}));
          }
        }
        chars += text.length;
        if (chars > 4000000) throw Error("SIZE");
        pages.push(text);
      } finally { page.cleanup(); }
    }
    if (!chars && !word) throw Error("EMPTY");
    if (word) {
      const bytes = await Packer.toBuffer(new Document({sections:[{children}]}));
      return {bytes};
    }
    return {pages};
  } finally {
    if (reader) await reader.terminate();
    await task.destroy();
  }
}

convert(workerData).then(result=>parentPort.postMessage(result)).catch(err=>{
  const code = err.name === "PasswordException" ? "PASSWORD" :
    ["SCAN","SIZE","EMPTY"].includes(err.message) ? err.message : "INVALID";
  parentPort.postMessage({error:code});
});
