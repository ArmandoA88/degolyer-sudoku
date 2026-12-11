import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {createRequire} from 'node:module';
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {build} from 'esbuild';
import {LocalDatabase} from '../standalone/db';

const project=process.cwd(),bundleDirectory=mkdtempSync(path.join(tmpdir(),'teacher-pin-api-'));
const bundledFile=path.join(bundleDirectory,'api.cjs');
await build({
  stdin:{contents:`export {GET,POST} from './app/api/game/route.ts'; export {setLocalDatabase} from './standalone/cloudflare.ts'; export {withLocalIdentity,localTeacher} from './standalone/auth.ts';`,resolveDir:project,sourcefile:'teacher-pin-api-fixture.ts'},
  outfile:bundledFile,bundle:true,platform:'node',format:'cjs',target:'node24',logLevel:'silent',
  plugins:[{name:'isolated-local-bindings',setup(builder){
    builder.onResolve({filter:/^cloudflare:workers$/},()=>({path:path.join(project,'standalone/cloudflare.ts')}));
    builder.onResolve({filter:/chatgpt-auth(?:\.ts)?$/},()=>({path:path.join(project,'standalone/auth.ts')}));
  }}],
});
const {GET,POST,setLocalDatabase,withLocalIdentity,localTeacher}=createRequire(import.meta.url)(bundledFile);
after(()=>rmSync(bundleDirectory,{recursive:true,force:true}));
const migrations=readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort().map(name=>({name,sql:readFileSync(path.join('drizzle',name),'utf8')}));
const origin='http://127.0.0.1:8799';

function fixture(t:{after:(fn:()=>void)=>void}){
  const directory=mkdtempSync(path.join(tmpdir(),'teacher-pin-db-'));
  const local=new LocalDatabase(path.join(directory,'classroom.sqlite'),migrations);
  setLocalDatabase(local);
  t.after(()=>{local.close();rmSync(directory,{recursive:true,force:true});});
  function device(identity:unknown=null){
    const cookies=new Map<string,string>();
    return async(payload?:Record<string,unknown>,allowError=false)=>{
      const headers:Record<string,string>={origin};
      if(cookies.size)headers.cookie=[...cookies].map(([name,value])=>`${name}=${value}`).join('; ');
      if(payload)headers['content-type']='application/json';
      const request=new Request(origin+'/api/game',{method:payload?'POST':'GET',headers,body:payload?JSON.stringify(payload):undefined});
      const response=await withLocalIdentity(identity,()=>payload?POST(request):GET(request));
      for(const cookie of response.headers.getSetCookie()){
        const [pair]=cookie.split(';'),equal=pair.indexOf('=');cookies.set(pair.slice(0,equal),pair.slice(equal+1));
      }
      const data=await response.json();
      if(!allowError)assert.ok(response.ok&&!data.error,`${payload?.action??'state'} returned ${response.status}: ${JSON.stringify(data)}`);
      return {status:response.status,data};
    };
  }
  const teacher=device(localTeacher);
  return {local,teacher,device,setup:()=>teacher({action:'setup',name:'PIN fixture classroom',teacherName:'Fixture teacher'})};
}
const savedStudent=(value:Record<string,unknown>)=>({avatar:'dolphin',theme:'navy',levelId:'mini',goal:3,...value});
function assertNoPins(value:unknown){
  if(!value||typeof value!=='object')return;
  for(const [key,item] of Object.entries(value)){
    assert.ok(!['pin','pin_display','pin_hash','pinHash'].includes(key),`Public response leaked ${key}.`);
    assertNoPins(item);
  }
}

test('new registration remembers leading-zero PIN for the teacher without exposing credentials to students or the roster',async t=>{
  const f=fixture(t);await f.setup();
  const student=f.device(),registered=(await student({action:'register',name:'New reader',pin:'0042',pin_display:'9999'})).data;
  assertNoPins(registered);assertNoPins((await student()).data);
  const row=f.local.sqlite.prepare('SELECT pin_hash,pin_display FROM students WHERE id=?').get(registered.student.id)!;
  assert.equal(row.pin_display,'0042');assert.ok(row.pin_hash!=='0042');assert.match(String(row.pin_hash),/^[0-9a-f]+:[0-9a-f]+$/);
  const dashboard=(await f.teacher()).data.dashboard;
  assert.equal(dashboard.students[0].pin,'0042');
  assert.ok(!JSON.stringify(dashboard.activity).includes('0042'));
  assertNoPins((await f.device()({action:'roster'})).data);
  assertNoPins((await f.device()()).data);
  const anotherTeacher=f.device({...localTeacher,userId:'not-the-owner'});
  assertNoPins((await anotherTeacher()).data);assert.equal((await anotherTeacher()).data.dashboard,undefined);
  assert.equal((await student({action:'saveStudent',student:savedStudent({id:registered.student.id,name:'New reader',pin:'5555'})},true)).status,403);
  assert.equal((await f.teacher()).data.dashboard.students[0].pin,'0042');
});

test('legacy migration adds an unavailable readable PIN while preserving the old hash, balance, avatar, and saved rows',async t=>{
  const directory=mkdtempSync(path.join(tmpdir(),'teacher-pin-migration-')),filename=path.join(directory,'classroom.sqlite');
  let local=new LocalDatabase(filename,migrations.filter(migration=>!migration.name.includes('teacher_readable_pins')));
  t.after(()=>{local.close();rmSync(directory,{recursive:true,force:true});});
  local.sqlite.prepare('INSERT INTO students(id,classroom_id,code,pin_hash,name,avatar,theme,level_id,goal,coins,total_solved) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('legacy','main','old-code','old-salted-hash','Legacy learner','buddy','navy','mini',3,240,12);
  const before=local.sqlite.prepare('SELECT * FROM students WHERE id=?').get('legacy')!;
  local.close();local=new LocalDatabase(filename,migrations);
  const after=local.sqlite.prepare('SELECT * FROM students WHERE id=?').get('legacy')!;
  assert.equal(after.pin_display,null);
  for(const [key,value] of Object.entries(before))assert.deepEqual(after[key],value,`Migration changed ${key}.`);
});

test('a legacy PIN is learned only after successful login, and edits without PIN preserve it',async t=>{
  const f=fixture(t);await f.setup();
  await f.teacher({action:'saveStudent',student:savedStudent({name:'Returning reader',pin:'0073'})});
  let teacherRow=(await f.teacher()).data.dashboard.students[0];
  f.local.sqlite.prepare('UPDATE students SET pin_display=NULL,coins=315,total_solved=8 WHERE id=?').run(teacherRow.id);
  assert.equal((await f.teacher()).data.dashboard.students[0].pin,null);
  const student=f.device();
  const wrong=await student({action:'login',name:'Returning reader',pin:'0000'},true);
  assert.equal(wrong.status,401);assert.equal((await f.teacher()).data.dashboard.students[0].pin,null);
  assertNoPins(wrong.data);
  assertNoPins((await student({action:'login',name:'Returning reader',pin:'0073'})).data);
  teacherRow=(await f.teacher()).data.dashboard.students[0];
  assert.equal(teacherRow.pin,'0073');
  await f.teacher({action:'saveStudent',student:savedStudent({id:teacherRow.id,name:'Renamed reader',goal:4})});
  teacherRow=(await f.teacher()).data.dashboard.students[0];
  assert.equal(teacherRow.pin,'0073');assert.equal(teacherRow.coins,315);assert.equal(teacherRow.totalSolved,8);
  assert.equal((await student()).data.student.name,'Renamed reader');
});

test('teacher resets replace the readable PIN and hash together and revoke old sessions',async t=>{
  const f=fixture(t);await f.setup();
  const student=f.device();const registered=(await student({action:'register',name:'Reset reader',pin:'1234'})).data.student;
  const before=f.local.sqlite.prepare('SELECT pin_hash FROM students WHERE id=?').get(registered.id)!;
  await f.teacher({action:'saveStudent',student:savedStudent({id:registered.id,name:'Reset reader',pin:'0008'})});
  assert.equal((await f.teacher()).data.dashboard.students[0].pin,'0008');
  assert.notEqual(f.local.sqlite.prepare('SELECT pin_hash FROM students WHERE id=?').get(registered.id)!.pin_hash,before.pin_hash);
  assert.equal((await student()).data.student,null);
  assert.equal((await student({action:'login',name:'Reset reader',pin:'1234'},true)).status,401);
  assertNoPins((await student({action:'login',name:'Reset reader',pin:'0008'})).data);
  const snapshot=f.local.sqlite.prepare('SELECT pin_hash,pin_display FROM students WHERE id=?').get(registered.id);
  assert.equal((await f.teacher({action:'saveStudent',student:savedStudent({id:registered.id,name:'Reset reader',pin:'oops'})},true)).status,400);
  assert.deepEqual(f.local.sqlite.prepare('SELECT pin_hash,pin_display FROM students WHERE id=?').get(registered.id),snapshot);
});

test('a PIN reset between verification and login commit cannot restore the old readable PIN or create a session',async t=>{
  const f=fixture(t);await f.setup();
  await f.teacher({action:'saveStudent',student:savedStudent({name:'Race reader',pin:'0012'})});
  await f.teacher({action:'saveStudent',student:savedStudent({name:'Reset reference',pin:'9001'})});
  const target=f.local.sqlite.prepare('SELECT id FROM students WHERE name=?').get('Race reader')!;
  const replacement=f.local.sqlite.prepare('SELECT pin_hash FROM students WHERE name=?').get('Reset reference')!;
  const batch=f.local.batch.bind(f.local);let injected=false;
  f.local.batch=async statements=>{
    if(!injected&&statements[0]?.query.startsWith('UPDATE students SET pin_display=')){
      injected=true;f.local.sqlite.prepare('UPDATE students SET pin_hash=?,pin_display=? WHERE id=?').run(replacement.pin_hash,'9001',target.id);
    }
    return batch(statements);
  };
  const student=f.device(),stale=await student({action:'login',name:'Race reader',pin:'0012'},true);
  assert.equal(stale.status,409);assert.equal(stale.data.code,'PIN_CHANGED');assertNoPins(stale.data);
  assert.equal(f.local.sqlite.prepare('SELECT pin_display FROM students WHERE id=?').get(target.id)!.pin_display,'9001');
  assert.equal(f.local.sqlite.prepare('SELECT COUNT(*) AS count FROM sessions WHERE student_id=?').get(target.id)!.count,0);
  assert.equal((await student()).data.student,null);
  assertNoPins((await student({action:'login',name:'Race reader',pin:'9001'})).data);
});
