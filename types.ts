export interface GameProps {
  onScoreUpdate?: (score: number) => void;
  onGameOver?: (finalScore: number) => void;
  language: 'ru' | 'en';
}

export type GameState = 'START' | 'PLAYING' | 'GAME_OVER';
