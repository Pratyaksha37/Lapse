import { render } from 'preact';
import '@/assets/tailwind.css';

function Popup() {
  return <main class="w-80 p-4 text-sm">Lapse</main>;
}

render(<Popup />, document.getElementById('app')!);
