import type { Message } from '@/lib/messages';
import { handleMessage } from '@/lib/handlers';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: Message, sender) => handleMessage(msg, sender.tab?.id));
});
