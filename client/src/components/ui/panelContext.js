import { createContext } from 'react';

// Inside a page section that already draws a card (the investigation
// workspace), panels render flush instead of nesting another box.
export const PanelFlushContext = createContext(false);
