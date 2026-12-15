const crypto = require("node:crypto");

// The CRX3 header and its proof messages use length-delimited protobuf fields.
function fields(data, number) {
  let pos = 0;
  function integer() {
    let value = 0;
    for (let shift=0; shift<=28 && pos<data.length; shift+=7) {
      const b = data[pos++];
      value += (b & 127) * 2**shift;
      if (!(b & 128)) return value;
    }
    throw Error("Invalid CRX integer");
  }
  const values = [];
  while (pos < data.length) {
    const tag = integer();
    if (tag % 8 !== 2) throw Error("Unsupported CRX field");
    const len = integer();
    if (pos+len > data.length) throw Error("Truncated CRX");
    if (tag === number*8+2) values.push(data.subarray(pos,pos+len));
    pos += len;
  }
  return values;
}

function verifyCrx3(buf, id) {
  if (buf.toString("ascii",0,4)!=="Cr24" || buf.readUInt32LE(4)!==3) throw Error("Expected CRX3");
  const end = 12 + buf.readUInt32LE(8);
  if (end > 1048576 || buf.readUInt32LE(end)!==0x04034b50) throw Error("Invalid CRX payload");
  const header = buf.subarray(12,end);
  const [signed] = fields(header,10000);
  const [hash] = fields(signed,1);
  const expected = Buffer.from([...id].map(c=> (c.charCodeAt(0)-97).toString(16)).join(""),"hex");
  if (!hash.equals(expected)) throw Error("Incorrect store ID");
  const size = Buffer.alloc(4);
  size.writeUInt32LE(signed.length);
  for (const proof of [...fields(header,2),...fields(header,3)]) {
    const [key] = fields(proof,1), [signature] = fields(proof,2);
    if (!crypto.createHash("sha256").update(key).digest().subarray(0,16).equals(hash)) continue;
    const verifier = crypto.createVerify("sha256");
    verifier.update(Buffer.from("CRX3 SignedData\0"));
    verifier.update(size);
    verifier.update(signed);
    verifier.update(buf.subarray(end));
    if (verifier.verify({key,format:"der",type:"spki"},signature)) return buf.subarray(end);
  }
  throw Error("Missing or invalid publisher proof");
}
module.exports = {verifyCrx3};
