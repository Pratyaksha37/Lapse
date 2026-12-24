import type { Message } from '@/lib/messages';

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: Message, sender) => {
    switch (msg.type) {
      case 'detection': {
        // Remember the latest detection per tab for the popup (session only).
        const tabId = sender.tab?.id;
        if (tabId !== undefined) {
          return browser.storage.session.set({ [`detection:${tabId}`]: msg.detection }).then(() => true);
        }
        return;
      }
    }
  });
});
