import { render } from 'preact';
import '@/assets/tailwind.css';
import '@/components/lapse.css';
import { App } from './App';

render(<App />, document.getElementById('app')!);
