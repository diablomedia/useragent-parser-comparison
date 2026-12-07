import { render } from 'svelte/server';
import App from './App.svelte';

export function renderDashboard(data) {
    return render(App, { props: { data } }).body;
}
