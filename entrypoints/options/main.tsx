import { render } from 'preact';
import '@/assets/tailwind.css';
import '@/components/lapse.css';
import { Options } from './Options';

render(<Options />, document.getElementById('app')!);
