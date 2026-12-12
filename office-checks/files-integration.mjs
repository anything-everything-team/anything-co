import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from '../anything-co/node_modules/miniflare/dist/src/index.js';
import { handleFiles } from '../office/src/files.js';

const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default { fetch(){return new Response("ok")} }', d1Databases: { DB: '06417cc7-301b-4c93-868b-e839f4dd179c' } }));
try {
  const db = await mf.getD1Database('DB');
  await db.prepare('CREATE TABLE office_spaces (id TEXT PRIMARY KEY)').run();
  await db.prepare('CREATE TABLE office_members (space_id TEXT, person_id TEXT, role TEXT, PRIMARY KEY (space_id,person_id))').run();
  const migration = await readFile(new URL('../office/migrations/0002_files.sql', import.meta.url), 'utf8');
  await db.batch(migration.split(';').map(part => part.trim()).filter(Boolean).map(sql => db.prepare(sql)));
  const alice = {id:'alice', name:'Alice', role:'owner'};
  const bob = {id:'bob', name:'Bob', role:'editor'};
  const eve = {id:'eve', name:'Eve', role:'viewer'};
  const other = {id:'other', name:'Other', role:'owner'};
  const spaces = {one:[alice,bob,eve], two:[other]};
  for (const [space, roster] of Object.entries(spaces)) {
    await db.prepare('INSERT INTO office_spaces VALUES(?)').bind(space).run();
    for (const member of roster) await db.prepare('INSERT INTO office_members VALUES(?,?,?)').bind(space,member.id,member.role).run();
  }
  async function go(path,{member=alice,space='one',method='GET',json,body,headers={},status=200}={}) {
    if (json !== undefined) { headers={...headers, 'Content-Type':'application/json'}; body=JSON.stringify(json); }
    const request=new Request('https://office.example'+path,{method,headers,body});
    const reply=await handleFiles(request,{env:{DB:db},member,space:{id:space},path:new URL(request.url).pathname,members:async()=>spaces[space]});
    const data=reply.headers.get('Content-Type')?.startsWith('application/json')?await reply.json():new Uint8Array(await reply.arrayBuffer());
    assert.equal(reply.status,status,`${method} ${path}: ${JSON.stringify(data)}`);
    return {data,headers:reply.headers};
  }
  const createFolder = async (name,parent='') => (await go('/files',{method:'POST',json:{name,parent},status:201})).data;
  const top=await createFolder('Top');
  const child=await createFolder('Nested',top.id);
  const content=new Uint8Array([0,1,2,255]);
  const file=(await go(`/files/upload?name=Roadmap%20%E2%80%94%20v2.bin&parent=${child.id}`,{method:'POST',body:content,headers:{'Content-Type':'application/octet-stream'},status:201})).data;
  assert.equal(file.size,4);
  const first=(await go('/files')).data.items;
  assert.deepEqual(new Set(first.map(x=>x.id)),new Set([top.id,child.id,file.id]));
  assert.equal((await go('/files',{member:other,space:'two'})).data.items.length,0);
  const downloaded=await go(`/files/${file.id}/download`);
  assert.deepEqual(downloaded.data,content);
  assert.match(downloaded.headers.get('Content-Disposition'), /Roadmap%20%E2%80%94%20v2.bin/);
  await go(`/files/${file.id}/download`,{member:other,space:'two',status:404});
  await go(`/files/${top.id}`,{method:'PATCH',json:{parent:child.id},status:400});
  await go(`/files/${file.id}/star`,{member:eve,method:'PATCH',json:{starred:true}});
  assert.equal((await go('/files',{member:eve})).data.items.find(x=>x.id===file.id).starred,1);
  assert.equal((await go('/files',{member:bob})).data.items.find(x=>x.id===file.id).starred,0);
  await go('/files',{member:eve,method:'POST',json:{name:'Forbidden'},status:403});
  await go('/files/upload?name=big.bin',{method:'POST',body:new Uint8Array(1572865),status:413});
  await go(`/files/${top.id}`,{method:'DELETE'});
  assert.equal((await go('/files',{member:eve})).data.items.length,0);
  await go(`/files/${file.id}/download`,{status:404});
  await go(`/files/${top.id}/restore`,{method:'PATCH'});
  assert.equal((await go('/files',{member:eve})).data.items.length,3);
  assert.deepEqual((await go(`/files/${file.id}/download`)).data, content);
  await go(`/files/${file.id}`,{method:'PATCH',json:{name:'Owner notes.bin',parent:''}});
  assert.equal((await go(`/files/${file.id}`)).data.parent,'');

  const sent=(await go('/mail',{method:'POST',json:{subject:'Roadmap notes',message:'Private update',recipients:['bob'],attachments:[file.id]},status:201})).data;
  assert.equal((await go('/mail',{member:eve})).data.messages.length,0);
  assert.equal((await go('/mail',{member:other,space:'two'})).data.messages.length,0);
  await go(`/mail/${sent.id}`,{member:eve,status:404});
  await go(`/mail/${sent.id}`,{member:eve,method:'PATCH',json:{read:true},status:404});
  const inbox=(await go('/mail',{member:bob})).data.messages[0];
  assert.equal(inbox.readAt,null);
  assert.equal(inbox.isRecipient,1);
  assert.equal(inbox.attachments[0].id,file.id);
  assert.equal((await go(`/mail/${sent.id}`,{member:bob})).data.messages[0].message,'Private update');
  await go(`/mail/${sent.id}`,{member:bob,method:'PATCH',json:{archived:true,read:true}});
  assert.ok((await go('/mail',{member:bob})).data.messages[0].archivedAt);
  assert.equal((await go('/mail')).data.messages[0].archivedAt,null);
  await go('/mail',{member:bob,method:'POST',json:{subject:'Re: Roadmap notes',message:'Cannot add Eve',recipients:['alice','eve'],replyTo:sent.id},status:400});
  await go('/mail',{member:bob,method:'POST',json:{subject:'Re: Roadmap notes',message:'Got it',recipients:['alice'],replyTo:sent.id},status:201});
  assert.equal((await go(`/mail/${sent.id}`)).data.messages.length,2);
  await go('/mail',{method:'POST',json:{subject:'Other tenant',message:'Forbidden',recipients:['other']},status:400});
  await go(`/files/${file.id}`,{method:'DELETE'});
  await go(`/files/${file.id}/purge`,{member:bob,method:'DELETE',status:403});
  await go(`/files/${file.id}/purge`,{method:'DELETE'});
  const remaining=await db.prepare('SELECT count(*) n FROM office_drive_blobs').first();
  assert.equal(remaining.n,0);
  console.log('Drive and Mail passed real D1 integration: binary bytes, scoped access, limits, folders, restore, trash, threads and per-recipient state.');
} finally { await mf.dispose(); }
