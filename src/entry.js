// One build, two pages. /#look loads only the look test; every other address loads the game.
if (location.hash === '#look') await import('./look/look.js');
else await import('./main.js');
