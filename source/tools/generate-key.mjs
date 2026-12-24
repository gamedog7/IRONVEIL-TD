import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford Base32, 32 symbols = 5 bits each
let key = '';
for (let i = 0; i < 50; i++) {
  let b;
  do { b = crypto.randomBytes(1)[0]; } while (b >= 224); // rejection sampling: uniform in [0,31]
  key += alphabet[b & 31];
}
const grouped = key.match(/.{1,5}/g).join('-');
const salt = crypto.randomBytes(32);
const iterations = 310000;
const verifier = crypto.pbkdf2Sync(Buffer.from(key, 'utf8'), salt, iterations, 32, 'sha256');

const securityJs = `// AUTO-GENERATED ACCESS CONTROL — PBKDF2-HMAC-SHA256 verifier only. No plaintext key is stored here.
export const SECURITY_CONFIG = Object.freeze({
  algorithm: 'PBKDF2-HMAC-SHA256',
  iterations: ${iterations},
  saltB64: '${salt.toString('base64')}',
  verifierB64: '${verifier.toString('base64')}',
  entropyBits: 250,
  keyLength: 50,
  alphabet: 'Crockford Base32 (32 symbols, 5 bit/symbol)'
});
`;
fs.writeFileSync(path.join(root, 'wwwroot', 'js', 'security.js'), securityJs, 'utf8');

const keyTxt = `IRONVEIL // 钢铁防线 — 开发者模式访问密钥
============================================================
原始密钥 (50 字符)：
${key}

分组显示 (每 5 位一组，输入时可带空格或连字符)：
${grouped}

------------------------------------------------------------
熵值说明
- 生成方式：操作系统密码学安全随机数 (CSPRNG)，逐字符拒绝采样
- 字符集：Crockford Base32（32 个符号，排除 I / L / O / U）
- 每位字符携带 log2(32) = 5 bit 熵
- 总熵值：50 × 5 = 250 bit（恰好 250 比特）
- 密钥空间：2^250 ≈ 1.81 × 10^75

校验方式
- 算法：PBKDF2-HMAC-SHA256
- 迭代：${iterations}
- 盐值 (Base64)：${salt.toString('base64')}
- 校验值 (Base64)：${verifier.toString('base64')}
- 应用内只保存盐值与校验值，不保存明文密钥。
- 本文件是明文密钥的唯一副本，请妥善保管；遗失后无法找回，只能重新生成。
============================================================
`;
fs.writeFileSync(path.join(root, '..', '开发者密钥.txt'), keyTxt, 'utf8');
console.log('KEY=' + key);
console.log('GROUPED=' + grouped);
console.log('ENTROPY=' + (50 * Math.log2(32)) + ' bits');
