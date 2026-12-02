require('dotenv').config();

const bcrypt = require('bcryptjs');
const { initializeDatabase, pool } = require('../config/db');
const UserModel = require('../models/UserModel');

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
      reject(new Error('Run this command from an interactive terminal so the password can be entered securely.'));
      return;
    }

    process.stdout.write(prompt);
    let value = '';
    const onData = chunk => {
      const character = chunk.toString('utf8');
      if (character === '\u0003') {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.removeListener('data', onData);
        reject(new Error('Admin setup cancelled.'));
      } else if (character === '\r' || character === '\n') {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (character === '\u0008' || character === '\u007f') {
        value = value.slice(0, -1);
      } else if (character >= ' ') {
        value += character;
      }
    };

    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
  });
}

async function main() {
  const [fullName, emailInput] = process.argv.slice(2);
  const email = (emailInput || '').trim().toLowerCase();
  if (!fullName || fullName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Usage: npm run create-admin -- "Admin Name" admin@example.com');
  }

  await initializeDatabase();
  if (await UserModel.findByEmail(email)) {
    throw new Error('That email is already registered. Use the admin panel to change an existing user role.');
  }

  const password = await readHidden('New admin password (minimum 10 characters): ');
  if (password.length < 10 || password.length > 128) {
    throw new Error('Password must be between 10 and 128 characters.');
  }
  const user = await UserModel.create({
    fullName: fullName.trim(),
    email,
    passwordHash: await bcrypt.hash(password, 12),
    role: 'admin',
  });
  process.stdout.write(`Administrator created: ${user.email}\n`);
}

main()
  .catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
