import type {DotsBoard, DotsDifficulty} from './dots';

export type DotsPlayer = {id:string;name:string};
export type DotsMatch = {
  id:string;
  mode:'computer'|'student';
  difficulty:DotsDifficulty|null;
  size:number;
  players:[DotsPlayer|null,DotsPlayer|null];
  board:DotsBoard;
  status:'waiting'|'playing'|'completed'|'cancelled';
  revision:number;
  createdAt:number;
  updatedAt:number;
  finishedAt:number|null;
  forfeitedBy:string|null;
  rewards?:[number,number];
};
export type DotsState = {match:DotsMatch|null;lobbies:DotsMatch[];history:DotsMatch[];coins:number};
