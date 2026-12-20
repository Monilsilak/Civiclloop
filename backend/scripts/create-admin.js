/**
 * Creates the first administrator (or promotes an existing account).
 * There is no default admin account and no HTTP endpoint for this on purpose.
 *
 *   npm run create-admin -- you@example.com "Your Name"
 *
 * The password is read from the ADMIN_PASSWORD env var or prompted for.
 */
import readline from 'node:readline/promises';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { AuditLog, User } from '../src/models/index.js';
import { hashPassword } from '../src/services/auth.service.js';
import { revokeAllSessions } from '../src/services/token.service.js';
import { schemas } from '../src/validators/schemas.js';

const [emailArg, nameArg = 'Administrator'] = process.argv.slice(2);
if (!emailArg) {
  console.error('Usage: npm run create-admin -- <email> ["Full Name"]');
  process.exit(1);
}
const email = emailArg.trim().toLowerCase();

try {
  await connectDb(env.MONGODB_URI, { retries: 1 });
  let user = await User.findOne({ email });
  if (user) {
    user.role = 'admin';
    user.isActive = true;
    await user.save();
    await revokeAllSessions(user._id);
    console.log(`Promoted existing account ${email} to admin. Its password is unchanged.`);
  } else {
    let password = process.env.ADMIN_PASSWORD;
    if (!password) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      password = await rl.question('Password (min 8 chars, letters + numbers; input is visible): ');
      rl.close();
    }
    const parsed = schemas.register.body.safeParse({ name: nameArg, email, password });
    if (!parsed.success) throw new Error(parsed.error.issues[0].message);
    user = await User.create({
      name: parsed.data.name,
      email,
      passwordHash: await hashPassword(password),
      role: 'admin',
      emailVerifiedAt: new Date(),
    });
    console.log(`Created administrator ${email}`);
  }
  await AuditLog.create({ action: 'admin.bootstrap_cli', targetType: 'User', targetId: user._id });
} catch (err) {
  console.error(`Failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
