let loading;
export function loadDigioSdk(environment = 'sandbox') {
  if (window.Digio) return Promise.resolve(window.Digio);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = environment === 'production'
      ? 'https://app.digio.in/sdk/v12/digio.js'
      : 'https://ext.digio.in/sdk/v12/digio.js';
    script.async = true;
    script.onload = () => window.Digio ? resolve(window.Digio) : reject(new Error('Digio Web SDK did not initialize.'));
    script.onerror = () => reject(new Error('Could not load Digio Web SDK.'));
    document.head.appendChild(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}
