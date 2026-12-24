import { render } from 'preact';
import '@/assets/tailwind.css';
import '@/components/lapse.css';
import { Guide } from './Guide';

const params = new URLSearchParams(location.search);
render(<Guide id={params.get('id') ?? ''} action={params.get('action') ?? undefined} />, document.getElementById('app')!);
