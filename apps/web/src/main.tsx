import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/be-vietnam-pro/800.css';
import './styles/app.css';
import { render } from 'preact';
import { App } from './App';
import { ThemeProvider } from './theme/ThemeContext';

render(
  <ThemeProvider>
    <App />
  </ThemeProvider>,
  document.getElementById('app')!,
);
