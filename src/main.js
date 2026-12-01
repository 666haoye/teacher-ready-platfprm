import { App } from './app/App.js';
import { installPhysicsLab } from './agent/PhysicsLab.js';
import './styles/main.css';
import { installIntro } from './ui/Intro.js';

const root = document.querySelector('#app');
const app = new App(root);
const disposeIntro = installIntro(root, () => app.view === 'home');

// 面向外部 Agent / 控制台的全局入口：window.PhysicsLab
installPhysicsLab(app);

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposeIntro();
    delete window.PhysicsLab;
    app.dispose();
  });
}
