const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {Worker} = require("node:worker_threads");
const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(),"argon-pdf-"));
const file = path.join(dir,"sample.pdf");
function convert(word) {
  const worker = new Worker(path.resolve(__dirname,"../src/services/pdf-convert.cjs"),{workerData:{file,word}});
  return new Promise((resolve,reject)=>{
    worker.on("message",msg=>{if(!msg.page) resolve(msg);});
    worker.once("error",reject);
    worker.once("exit",()=>reject(Error("Worker exited without a result")));
  }).finally(()=>worker.terminate());
}
function fixture() {
  const stream="BT /F 14 Tf 20 160 Td (Argon sample) Tj ET";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream"
  ];
  let pdf="%PDF-1.4\n", index="xref\n0 6\n0000000000 65535 f \n";
  objects.forEach((obj,i)=>{
    index+=String(pdf.length).padStart(10,"0")+" 00000 n \n";
    pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";
  });
  return pdf+index+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+pdf.length+"\n%%EOF";
}
(async()=>{
  try {
    fs.writeFileSync(file,fixture());
    assert.deepEqual((await convert(false)).pages,["Argon sample"]);
    const {bytes}=await convert(true);
    assert.equal(Buffer.from(bytes).subarray(0,2).toString(),"PK");
    assert.ok(Buffer.from(bytes).includes("word/document.xml"));
    fs.writeFileSync(file,"invalid");
    assert.equal((await convert(false)).error,"INVALID");
    fs.truncateSync(file,101*1024*1024);
    assert.equal((await convert(true)).error,"SIZE");
    console.log("PDF text, DOCX, invalid file and size checks passed");
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
})().catch(err=>{console.error(err);process.exitCode=1;});
