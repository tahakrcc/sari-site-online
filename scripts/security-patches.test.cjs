const { test } = require('node:test');
const assert = require('node:assert/strict');
const braces = require('braces');
const forge = require('node-forge');
test('ordinary brace compilation and expansion still work', () => {
  assert.deepEqual(braces.expand('src/{app,lib}/*.ts'), ['src/app/*.ts', 'src/lib/*.ts']);
  assert.equal(braces.compile('{a,b}'), '(a|b)');
});
test('deep patterns and direct ASTs are rejected before stack exhaustion', () => {
  const pattern = '{'.repeat(1000) + 'a,b' + '}'.repeat(1000);
  for (const fn of [braces.parse, braces.compile, braces.expand, braces.stringify]) assert.throws(() => fn(pattern), SyntaxError);
  let ast = { type: 'text', value: 'a' };
  for (let i = 0; i < 1000; i++) ast = { type: 'root', nodes: [ast] };
  for (const fn of [braces.compile, braces.expand, braces.stringify]) assert.throws(() => fn(ast), SyntaxError);
});
const keys = forge.pki.rsa.generateKeyPair(1024);
const digest = forge.md.sha256.create().update('security regression').digest().getBytes();
function signature(extra, omitNull = false) {
  const a = forge.asn1;
  const alg = [a.create(a.Class.UNIVERSAL, a.Type.OID, false, a.oidToDer(forge.oids.sha256).getBytes())];
  if (!omitNull) alg.push(a.create(a.Class.UNIVERSAL, a.Type.NULL, false, ''));
  if (extra) alg.push(a.create(a.Class.UNIVERSAL, a.Type.NULL, false, ''));
  const info = a.create(a.Class.UNIVERSAL, a.Type.SEQUENCE, true, [a.create(a.Class.UNIVERSAL, a.Type.SEQUENCE, true, alg), a.create(a.Class.UNIVERSAL, a.Type.OCTETSTRING, false, digest)]);
  return keys.privateKey.sign(a.toDer(info).getBytes(), 'NONE');
}
test('valid RSA SHA256 signatures with present/absent optional NULL verify', () => {
  assert.equal(keys.publicKey.verify(digest, signature(false)), true);
  assert.equal(keys.publicKey.verify(digest, signature(false, true)), true);
});
test('extra nested DigestAlgorithm element is rejected despite valid RSA padding', () => {
  const sig = signature(true);
  assert.throws(() => keys.publicKey.verify(digest, sig), /DigestInfo/);
});
test('standard forge signing algorithms still verify', () => {
  for (const algorithm of ['md5', 'sha1', 'sha256', 'sha384', 'sha512']) {
    const md = forge.md[algorithm].create().update('compatible signing');
    const sig = keys.privateKey.sign(md);
    assert.equal(keys.publicKey.verify(md.digest().getBytes(), sig), true, algorithm);
  }
});
