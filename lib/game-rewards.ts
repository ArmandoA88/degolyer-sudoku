export const MATCH_COMPLETION_COINS=15;
export const MATCH_DRAW_BONUS=10;
export const MATCH_WIN_BONUS=20;
/** Coins are credited to each human, including the player who finishes second. */
export function matchRewards(players:readonly ({id:string}|null)[],winner:0|1|'draw'|null):[number,number]{
  return players.map((player,index)=>!player||player.id==='computer'||winner===null?0:MATCH_COMPLETION_COINS+(winner==='draw'?MATCH_DRAW_BONUS:winner===index?MATCH_WIN_BONUS:0)) as [number,number];
}
/**
 * Include these statements in the same batch as the final guarded match update.
 * The ledger's primary key and changes() guard prevent repeated credits. Amounts
 * come from the saved authoritative match, never a client's proposed result.
 */
export function matchRewardStatements(db:D1Database,table:'dots_matches'|'connect_four_matches',game:'dots'|'connect-four',classroomId:string,matchId:string,revision:number,stamp:number){
  return ([0,1] as const).flatMap(player=>[
    db.prepare(`INSERT OR IGNORE INTO game_rewards(game_type,match_id,student_id,classroom_id,coins,awarded_at)
      SELECT ?,m.id,s.id,m.classroom_id,CAST(json_extract(m.data,'$.rewards[${player}]') AS INTEGER),?
      FROM ${table} m JOIN students s ON s.id=m.player${player}_id AND s.classroom_id=m.classroom_id
      WHERE m.id=? AND m.classroom_id=? AND m.revision=? AND m.status='completed'
      AND json_extract(m.data,'$.forfeitedBy') IS NULL AND json_extract(m.data,'$.rewards[${player}]')>0`).bind(game,stamp,matchId,classroomId,revision),
    db.prepare(`UPDATE students SET coins=coins+(SELECT coins FROM game_rewards WHERE game_type=? AND match_id=? AND student_id=students.id),last_seen=?
      WHERE classroom_id=? AND id=(SELECT player${player}_id FROM ${table} WHERE id=? AND classroom_id=?) AND changes()=1`).bind(game,matchId,stamp,classroomId,matchId,classroomId),
  ]);
}
export async function studentCoins(db:D1Database,classroomId:string,studentId:string){
  const row=await db.prepare('SELECT coins FROM students WHERE id=? AND classroom_id=?').bind(studentId,classroomId).first<{coins:number}>();
  return row?.coins??0;
}
