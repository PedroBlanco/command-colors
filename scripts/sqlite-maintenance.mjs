/** Trusted local operator CLI; never expose to HTTP. Requires Node 22.16+ node:sqlite. */
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {lstat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openSqliteComposition} from '../packages/sqlite-store/sqlite.mjs';
import {inspectSchema} from '../packages/sqlite-store/schema-version.mjs';
import {createVerifiedBackup, restoreVerifiedBackup, verifyBackup} from '../packages/sqlite-store/backup.mjs';

async function requireFile(path) {
  const info = await lstat(path);
  if (!info.isFile()) throw new Error('SOURCE_NOT_REGULAR_FILE');
}

export async function main(args) {
  const [command, ...rest] = args;
  if (command === 'backup' && rest.length === 2) {
    const [from, to] = rest.map(path => resolve(path));
    if (from === to) throw new Error('BACKUP_SOURCE_EQUALS_DESTINATION');
    await requireFile(from); // opening a non-existent SQLite file must never create an empty DB
    const db = new DatabaseSync(from, {readOnly: true});
    try {
      const result = await createVerifiedBackup({sourceDb: db, destination: to});
      return {operation: 'backup', ...result};
    } finally {db.close();}
  }
  if (command === 'verify' && rest.length === 1) {
    return {operation: 'verify', ...await verifyBackup({backupPath: resolve(rest[0])})};
  }
  if (command === 'restore' && rest.length === 2) {
    const result = await restoreVerifiedBackup({backupPath: resolve(rest[0]), destination: resolve(rest[1])});
    return {operation: 'restore', ...result};
  }
  if (command === 'account-list' && rest.length === 1) {
    const file = resolve(rest[0]);
    await requireFile(file);
    const db = new DatabaseSync(file, {readOnly:true});
    try {
      if (inspectSchema(db).status !== 'current') throw new Error('DATABASE_NOT_INITIALIZED');
      return {operation:command, handles:db.prepare('SELECT handle FROM accounts ORDER BY handle').all().map(row=>row.handle)};
    } finally {db.close();}
  }
  if (['account-create','account-reset','account-revoke'].includes(command) && rest.length === 2) {
    const [path, handle] = rest;
    const file = resolve(path);
    await requireFile(file);
    // No password in argv/environment or files; emit it once only after the
    // account operation succeeds. Do not initialize a missing or empty DB.
    const app = openSqliteComposition({file, existingOnly:true});
    try {
      const password = command === 'account-revoke' ? null : randomBytes(24).toString('base64url');
      const result = command === 'account-create' ? await app.identity.provisionAccount({handle,password})
        : command === 'account-reset' ? await app.accountAdmin.resetPassword({handle,password})
        : app.accountAdmin.revokeSessions({handle});
      if (!result.ok) throw new Error(result.code);
      return {operation:command, handle:result.handle,
        ...(password===null?{}:{password}), ...(result.revokedSessions===undefined?{}:{revokedSessions:result.revokedSessions})};
    } finally {app.close();}
  }
  throw new Error('USAGE: node scripts/sqlite-maintenance.mjs backup <source.sqlite> <new-backup.sqlite> | verify <backup.sqlite> | restore <backup.sqlite> <new-destination.sqlite> | account-list <database.sqlite> | account-create|account-reset|account-revoke <database.sqlite> <handle>');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main(process.argv.slice(2))
    .then(result => {console.log(JSON.stringify(result, null, 2));})
    .catch(error => {console.error(error.message); process.exitCode = 1;});
}
