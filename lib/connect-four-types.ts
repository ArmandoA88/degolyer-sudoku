import type {ConnectFourBoard,ConnectFourDifficulty} from './connect-four';
export type ConnectFourPlayer={id:string;name:string};
export type ConnectFourMatch={
  id:string;
  mode:'computer'|'student';
  difficulty:ConnectFourDifficulty|null;
  players:[ConnectFourPlayer|null,ConnectFourPlayer|null];
  board:ConnectFourBoard;
  status:'waiting'|'playing'|'completed'|'cancelled';
  revision:number;
  createdAt:number;
  updatedAt:number;
  finishedAt:number|null;
  forfeitedBy:string|null;
  rewards:[number,number];
};
export type ConnectFourState={match:ConnectFourMatch|null;lobbies:ConnectFourMatch[];history:ConnectFourMatch[];coins:number};
