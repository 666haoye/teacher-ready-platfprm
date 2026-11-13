import { App } from './app/App.js';
import { installPhysicsLab } from './agent/PhysicsLab.js';
import './styles/main.css';
import { AiDemo } from './ui/AiDemo.js';

const root = document.querySelector('#app');
const app = new App(root);
const aiDemo = new AiDemo();

// 面向外部 Agent / 控制台的全局入口：window.PhysicsLab
installPhysicsLab(app);

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    delete window.PhysicsLab;
    aiDemo.dispose();
    app.dispose();
  });
}
