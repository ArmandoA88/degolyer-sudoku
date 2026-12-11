/** Teacher-readable PINs in the packaged app; uses disposable classroom data only. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const executable=path.resolve(process.argv[2]||path.join(project,'..','DeGolyer-Sudoku-Server-Update.exe'));
mkdirSync(path.join(project,'outputs'),{recursive:true});
const fixture=mkdtempSync(path.join(project,'outputs','teacher pins smoke '));
const dataDir=path.join(fixture,'Saved classroom');
const listener=net.createServer();await new Promise(resolve=>listener.listen(0,'127.0.0.1',resolve));
const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
const origin=`http://127.0.0.1:${port}`;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let child,log='';
async function start(){
  child=spawn(executable,['--offline','--no-open','--host','127.0.0.1','--port',String(port),'--data-dir',dataDir],{cwd:fixture,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',chunk=>log+=chunk);child.stderr.on('data',chunk=>log+=chunk);
  let failure;child.once('error',error=>failure=error);
  for(let attempt=0;attempt<150;attempt++){
    if(failure)throw failure;
    assert.equal(child.exitCode,null,'Fixture server must stay running.');
    try{if((await fetch(origin+'/health',{signal:AbortSignal.timeout(500)})).ok)return;}catch{}
    await sleep(100);
  }
  throw new Error('Fixture server did not become ready: '+log.slice(-2000));
}
async function stop(){
  if(!child||child.exitCode!==null)return;
  const current=child;current.kill('SIGTERM');
  await Promise.race([new Promise(resolve=>current.once('exit',resolve)),sleep(3000)]);
  if(current.exitCode===null)current.kill('SIGKILL');
}
function device(teacher=false,extraHeaders={}){
  const cookies=new Map();
  return async(payload,allowError=false)=>{
    const headers={origin,...extraHeaders};if(payload)headers['content-type']='application/json';
    if(cookies.size)headers.cookie=[...cookies].map(([key,value])=>key+'='+value).join('; ');
    const response=await fetch(origin+(teacher?'/teacher/api/game':'/api/game'),{method:payload?'POST':'GET',headers,body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(10000)});
    for(const cookie of response.headers.getSetCookie()){const pair=cookie.split(';')[0],separator=pair.indexOf('=');cookies.set(pair.slice(0,separator),pair.slice(separator+1));}
    const data=await response.json();
    if(!allowError)assert.ok(response.ok&&!data.error,`Fixture request failed (${response.status}).`);
    return {status:response.status,data};
  };
}
function noPins(value){
  if(!value||typeof value!=='object')return;
  for(const [key,child] of Object.entries(value)){
    assert.ok(!['pin','pin_display','pin_hash'].includes(key),'Student/public responses must not contain credential fields.');
    noPins(child);
  }
}
const pass=message=>console.log('PASS '+message);
try{
  await start();
  const teacher=device(true),anonymous=device(),student=device(),classmate=device();
  await teacher({action:'setup',name:'Teacher PIN isolated classroom',teacherName:'Test teacher'});
  const signup=(await student({action:'register',name:'PIN fixture learner',pin:'0027'})).data;
  const id=signup.student.id;
  noPins(signup);
  await classmate({action:'register',name:'PIN fixture classmate',pin:'8531'});
  const findPin=async()=>(await teacher()).data.dashboard.students.find(row=>row.id===id).pin;
  assert.equal(await findPin(),'0027','The teacher sees leading-zero PINs exactly.');
  noPins((await anonymous()).data);noPins((await anonymous({action:'roster'})).data);
  noPins((await student()).data);noPins((await classmate()).data);
  const spoofed=device(false,{'x-user-id':'standalone-teacher','x-teacher':'true'});
  const spoofedState=(await spoofed()).data;assert.equal(spoofedState.isTeacher,false);noPins(spoofedState);
  noPins((await student({action:'dots',command:'state'})).data);
  noPins((await student({action:'connect-four',command:'state'})).data);
  pass('Only the teacher API displays readable PINs; public, student, roster, and game responses omit them.');

  const edit={id,name:'PIN fixture renamed',avatar:'buddy',theme:'navy',levelId:'easy',goal:2};
  await teacher({action:'saveStudent',student:edit});assert.equal(await findPin(),'0027');
  await stop();await start();assert.equal(await findPin(),'0027','Teacher PIN survives restart.');
  let local=new DatabaseSync(path.join(dataDir,'classroom.sqlite'));
  try{local.prepare('UPDATE students SET pin_display=NULL WHERE id=?').run(id);}finally{local.close();}
  assert.equal(await findPin(),null,'Legacy students show no invented PIN.');
  assert.equal((await device()({action:'login',name:edit.name,pin:'9999'},true)).status,401);
  assert.equal(await findPin(),null,'An incorrect sign-in cannot set a readable PIN.');
  noPins((await device()({action:'login',name:edit.name,pin:'0027'})).data);
  assert.equal(await findPin(),'0027','A verified returning sign-in supplies the readable PIN.');
  pass('Profile edits preserve PINs; legacy PINs appear only after correct sign-in and survive restart.');

  await teacher({action:'saveStudent',student:{...edit,pin:'0072'}});
  assert.equal(await findPin(),'0072');
  assert.equal((await device()({action:'login',name:edit.name,pin:'0027'},true)).status,401);
  const returning=(await device()({action:'login',name:edit.name,pin:'0072'})).data;
  assert.equal(returning.student.id,id);assert.equal(returning.student.coins,0);noPins(returning);
  await teacher({action:'saveStudent',student:{name:'Teacher added fixture',pin:'0048',avatar:'buddy',theme:'navy',levelId:'mini',goal:2}});
  let teacherState=(await teacher()).data;
  assert.equal(teacherState.dashboard.students.find(row=>row.name==='Teacher added fixture').pin,'0048');
  assert.ok(teacherState.dashboard.activity.every(event=>!['0027','0072','0048','8531'].some(pin=>event.text.includes(pin))),'Activity must never include PIN values.');
  local=new DatabaseSync(path.join(dataDir,'classroom.sqlite'),{readOnly:true});
  try{
    const stored=local.prepare('SELECT pin_hash,pin_display FROM students WHERE id=?').get(id);
    assert.notEqual(stored.pin_hash,'0072');assert.match(stored.pin_hash,/^[a-f0-9]+:[a-f0-9]+$/);assert.equal(stored.pin_display,'0072');
  }finally{local.close();}
  await stop();await start();assert.equal(await findPin(),'0072');
  pass('Teacher add/reset updates readable PINs while sign-in hashes and account ownership stay authoritative.');
  writeFileSync(path.join(fixture,'verification.json'),JSON.stringify({passed:true,teacherOnly:true,leadingZero:true,verifiedLegacyCapture:true,reset:true,privateStudentState:true,restart:true},null,2));
}finally{
  await stop();writeFileSync(path.join(fixture,'server.log'),log);
}
