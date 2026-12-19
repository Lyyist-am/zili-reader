import { createRoot } from 'react-dom/client';
import OverlayApp from './OverlayApp';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('找不到浮窗根节点');

createRoot(container).render(<OverlayApp />);
