import {DOTS_SIZES,chooseDotsMove,dotsMove,newDotsBoard,type DotsDifficulty} from './dots';
import type {DotsMatch,DotsState} from './dots-types';
import {matchRewards,matchRewardStatements,studentCoins} from './game-rewards';

type MatchRow = {id:string;classroom_id:string;player0_id:string;player1_id:string|null;status:string;revision:number;data:string;updated_at:number};
type Learner = {id:string;name:string};
export class DotsApiError extends Error {
  constructor(message:string,public status=400){super(message);}
}
const active="status IN ('waiting','playing')";
const member='(player0_id=? OR player1_id=?)';
const stale=()=>new DotsApiError('This match changed. Refresh the board and try again.',409);
const parse=(row:MatchRow):DotsMatch=>JSON.parse(row.data) as DotsMatch;
function matchId(value:unknown){
  if(typeof value!=='string'||value.length<1||value.length>100)throw new DotsApiError('Choose a match from the classroom lobby.');
  return value;
}
function revision(value:unknown){
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0)throw stale();
  return value;
}
async function rows(db:D1Database,query:string,...values:unknown[]){
  return (await db.prepare(query).bind(...values).all<MatchRow>()).results??[];
}
async function load(db:D1Database,classroomId:string,id:string){
  return db.prepare('SELECT * FROM dots_matches WHERE id=? AND classroom_id=?').bind(id,classroomId).first<MatchRow>();
}
async function current(db:D1Database,classroomId:string,studentId:string){
  return db.prepare(`SELECT * FROM dots_matches WHERE classroom_id=? AND ${member} AND ${active} ORDER BY updated_at DESC LIMIT 1`).bind(classroomId,studentId,studentId).first<MatchRow>();
}
export async function dotsState(db:D1Database,classroomId:string,studentId:string):Promise<DotsState>{
  const [playing,history,lobbies,coins]=await Promise.all([
    current(db,classroomId,studentId),
    rows(db,`SELECT * FROM dots_matches WHERE classroom_id=? AND ${member} AND status IN ('completed','cancelled') ORDER BY updated_at DESC,rowid DESC LIMIT 20`,classroomId,studentId,studentId),
    rows(db,"SELECT * FROM dots_matches WHERE classroom_id=? AND status='waiting' AND player0_id<>? ORDER BY updated_at DESC LIMIT 30",classroomId,studentId),
    studentCoins(db,classroomId,studentId),
  ]);
  return {match:playing?parse(playing):history[0]?parse(history[0]):null,lobbies:lobbies.map(parse),history:history.map(parse),coins};
}
/** All state transitions use one guarded statement so competing tabs cannot take two seats or overwrite a move. */
export async function dotsAction(db:D1Database,classroomId:string,learner:Learner,input:Record<string,unknown>):Promise<DotsState>{
  const command=input.command;
  if(command==='state')return dotsState(db,classroomId,learner.id);
  if(command==='create'){
    if(typeof input.size!=='number'||!(DOTS_SIZES as readonly number[]).includes(input.size))throw new DotsApiError('Choose a board size from the list.');
    if(input.mode!=='computer'&&input.mode!=='student')throw new DotsApiError('Choose a classmate or computer opponent.');
    if(input.mode==='computer'&&(typeof input.difficulty!=='string'||!['easy','medium','hard'].includes(input.difficulty)))throw new DotsApiError('Choose Easy, Medium, or Hard for the computer.');
    const stamp=Date.now(),difficulty=input.mode==='computer'?input.difficulty as DotsDifficulty:null;
    const match:DotsMatch={id:crypto.randomUUID(),mode:input.mode,difficulty,size:input.size,players:[{id:learner.id,name:learner.name},input.mode==='computer'?{id:'computer',name:`Computer · ${difficulty![0].toUpperCase()+difficulty!.slice(1)}`}:null],board:newDotsBoard(input.size),status:input.mode==='computer'?'playing':'waiting',revision:0,createdAt:stamp,updatedAt:stamp,finishedAt:null,forfeitedBy:null};
    const result=await db.prepare(`INSERT INTO dots_matches(id,classroom_id,player0_id,player1_id,status,revision,data,updated_at) SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM dots_matches WHERE classroom_id=? AND ${member} AND ${active})`).bind(match.id,classroomId,learner.id,match.players[1]?.id??null,match.status,match.revision,JSON.stringify(match),stamp,classroomId,learner.id,learner.id).run();
    if(!result.meta.changes)throw new DotsApiError('Finish or leave your current Dots and Boxes match before starting another.',409);
  }else if(command==='join'||command==='move'||command==='leave'){
    const row=await load(db,classroomId,matchId(input.matchId));
    if(!row)throw new DotsApiError('This match is no longer available.',404);
    const expected=revision(input.revision),match=parse(row),stamp=Date.now();
    if(command==='join'){
      if(row.player0_id===learner.id)throw new DotsApiError('Your table is waiting for another student.');
      if(row.status!=='waiting'||row.player1_id!==null)throw new DotsApiError('Another student has already joined this table.',409);
      if(row.revision!==expected)throw stale();
      match.players[1]={id:learner.id,name:learner.name};match.status='playing';match.revision++;match.updatedAt=stamp;
      const result=await db.prepare(`UPDATE dots_matches SET player1_id=?,status='playing',revision=?,data=?,updated_at=? WHERE id=? AND classroom_id=? AND revision=? AND status='waiting' AND player1_id IS NULL AND NOT EXISTS(SELECT 1 FROM dots_matches WHERE classroom_id=? AND ${member} AND ${active})`).bind(learner.id,match.revision,JSON.stringify(match),stamp,match.id,classroomId,expected,classroomId,learner.id,learner.id).run();
      if(!result.meta.changes)throw new DotsApiError('The table changed, or you already have an active match. Refresh the lobby.',409);
    }else{
      const player:0|1=row.player0_id===learner.id?0:row.player1_id===learner.id?1:(()=>{throw new DotsApiError('Only the two players can change this match.',403);})();
      if(row.revision!==expected)throw stale();
      if(row.status!=='waiting'&&row.status!=='playing')throw new DotsApiError('This match has finished. Start another match from the lobby.',409);
      if(command==='leave'){
        match.forfeitedBy=learner.id;match.finishedAt=stamp;
        if(row.status==='waiting')match.status='cancelled';
        else{match.status='completed';match.board.status='completed';match.board.winner=player===0?1:0;}
      }else{
        if(row.status!=='playing')throw new DotsApiError('Wait for a classmate to join before drawing a line.');
        if(typeof input.edge!=='number'||!Number.isSafeInteger(input.edge))throw new DotsApiError('Choose a line between two neighboring dots.');
        try{
          match.board=dotsMove(match.board,input.edge,player);
          // The computer completes any earned extra turns before the authoritative board is saved.
          if(match.mode==='computer'){
            for(let remaining=match.board.edges.length;match.board.status==='playing'&&match.board.turn===1&&remaining>0;remaining--)match.board=dotsMove(match.board,chooseDotsMove(match.board,match.difficulty!),1);
          }
        }catch(error){throw new DotsApiError(error instanceof Error?error.message:'Choose an available line.');}
        if(match.board.status==='completed'){match.status='completed';match.finishedAt=stamp;match.rewards=matchRewards(match.players,match.board.winner);}
      }
      match.revision++;match.updatedAt=stamp;
      const update=db.prepare(`UPDATE dots_matches SET status=?,revision=?,data=?,updated_at=? WHERE id=? AND classroom_id=? AND revision=? AND ${member} AND ${active}`).bind(match.status,match.revision,JSON.stringify(match),stamp,match.id,classroomId,expected,learner.id,learner.id);
      const results=await db.batch([update,...(match.status==='completed'&&!match.forfeitedBy?matchRewardStatements(db,'dots_matches','dots',classroomId,match.id,match.revision,stamp):[])]);
      if(!results[0].meta.changes)throw stale();
    }
  }else throw new DotsApiError('Choose an available Dots and Boxes action.');
  await db.prepare('UPDATE students SET last_seen=? WHERE id=? AND classroom_id=?').bind(Date.now(),learner.id,classroomId).run();
  return dotsState(db,classroomId,learner.id);
}
