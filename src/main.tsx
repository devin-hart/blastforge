import { render } from 'preact';
import { App } from './App';
import './styles.css';

const root = document.getElementById('app');
if (!root) throw new Error('main: #app element missing from index.html');
render(<App />, root);
