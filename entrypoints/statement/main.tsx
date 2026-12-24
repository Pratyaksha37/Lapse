import { render } from 'preact';
import '@/assets/tailwind.css';
import '@/components/lapse.css';
import { StatementImport } from './StatementImport';

render(<StatementImport />, document.getElementById('app')!);
