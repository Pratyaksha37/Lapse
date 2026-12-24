import { render } from 'preact';
import '@/assets/tailwind.css';
import '@/components/lapse.css';
import { Recap } from './Recap';

const y = Number(new URLSearchParams(location.search).get('year'));
render(<Recap initialYear={Number.isInteger(y) && y > 2000 ? y : undefined} />, document.getElementById('app')!);
