// The page starts here. This line only shows that it is published.
const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');
app.textContent = 'Temple of Light';
