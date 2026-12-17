import './styles/index.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { installTooltips } from './lib/tooltip';

installTooltips();
mount(App, { target: document.getElementById('app')! });
