import React, { useState } from 'react';
import SpaceCourierGame from './components/SpaceCourierGame';
import { Gamepad2 } from 'lucide-react';

export default function App() {
  const [currentScore, setCurrentScore] = useState(0);
  const [language, setLanguage] = useState<'en' | 'ru'>('ru');

  return (
    <div className="flex flex-col h-screen bg-gray-950 text-gray-100 font-sans">
      {/* Header */}
      <header className="flex-none h-16 border-b border-gray-800 bg-gray-900 flex items-center justify-between px-4 z-10">
        <div className="flex items-center gap-2 text-red-500">
          <Gamepad2 size={28} />
          <h1 className="font-bold text-xl tracking-tight text-white">GameZone</h1>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="hidden sm:block text-sm text-gray-400">
             Score: <span className="text-white font-mono">{currentScore}</span>
          </div>
          <button 
            onClick={() => setLanguage(l => l === 'en' ? 'ru' : 'en')}
            className="text-xs font-bold px-2 py-1 bg-gray-800 rounded border border-gray-700 hover:bg-gray-700 transition-colors uppercase"
          >
            {language}
          </button>
        </div>
      </header>

      {/* Main Game Area */}
      <main className="flex-1 w-full max-w-md mx-auto relative shadow-2xl overflow-hidden bg-black">
        <SpaceCourierGame 
          language={language}
          onScoreUpdate={setCurrentScore}
          onGameOver={(final) => console.log(`Game over! Final score: ${final}`)}
        />
      </main>

      {/* Footer / Instructions */}
      <footer className="flex-none py-4 bg-gray-900 text-center text-xs text-gray-500 hidden sm:block">
        <p>Use Arrow Keys or WASD to move. On mobile, tap left/right sides.</p>
      </footer>
    </div>
  );
}