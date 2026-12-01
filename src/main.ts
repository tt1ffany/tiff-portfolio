import './styles/main.css';

const hero = document.querySelector<HTMLElement>('#hero')!;

// Loaded separately so the page text appears without waiting for PixiJS
import('./pond/createPond')
  .then(({ createPond }) => createPond(hero))
  .catch((error) => {
    console.error(error);
    hero.classList.add('no-webgl');
  });