import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { get, put } from '@vercel/blob';
import app from '../server/index.js';
import { requestDb, initSchema } from '../server/db.js';
import { seedCatalogIfEmpty } from '../server/seed.js';

const filename = 'hearth-v1.sqlite';
export default async function handler(req, res) {
  res.setHeader('Cache-Control','private, no-store');
  if (req.url.split('?')[0] === '/api/health') return app(req,res);
  const path = '/tmp/hearth-' + randomUUID() + '.db';
  let conn;
  let phase='read';
  const end = res.end;
  try {
    const snapshot = await get(filename, {access:'private',useCache:false});
    if (snapshot) writeFileSync(path, new Uint8Array(await new Response(snapshot.stream).arrayBuffer()));
    phase='open';
    conn = new DatabaseSync(path);
    conn.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE;');
    await requestDb.run(conn, async () => {
      if (!snapshot) { initSchema(); seedCatalogIfEmpty(); }
      const changes = () => conn.prepare('SELECT total_changes() AS n').get().n;
      const before = changes();
      // Buffer the API response until the write is durable. A racing edit
      // must never silently replace another household's changes.
      phase='route';
      const args = await new Promise((resolve,reject) => {
        res.end = (...args) => { resolve(args); return res; };
        app(req,res,err => {
          if (err) reject(err);
          else res.status(404).json({error:'Unknown API route.'});
        });
      });
      if (res.statusCode < 400 && changes() !== before) {
        phase='write';
        await put(filename,readFileSync(path),{
          access:'private',addRandomSuffix:false,contentType:'application/octet-stream',
          ...(snapshot ? {allowOverwrite:true,ifMatch:snapshot.blob.etag} : {})
        });
      }
      res.end = end;
      end.apply(res,args);
    });
  } catch (error) {
    console.error('Storage request failed', phase, error.constructor.name, error.code, phase==='write' ? error.message.slice(0,180).replace(/[A-Za-z0-9_-]{25,}/g,'[redacted]') : '');
    res.end = end;
    if (!res.headersSent) {
      res.removeHeader('Content-Length');
      res.removeHeader('ETag');
      res.statusCode = 503;
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({error:'Kitchen data could not be synced. Please retry.'}));
    }
  } finally {
    conn?.close();
    rmSync(path,{force:true});
  }
}
