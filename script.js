// --- Adafruit IO Ecosystem Configuration ---
const ADAFRUIT_BASE_URL = 'https://io.adafruit.com/api/v2';

// Use an array to avoid repetition when creating/managing the lights dynamically
const lightsArray = [
    { id: 'light1', name: 'LIGHT1' },
    { id: 'light2', name: 'LIGHT2' },
    { id: 'light3', name: 'LIGHT3' },
    { id: 'light4', name: 'LIGHT4' },
    { id: 'led', name: 'MAIN LED' }
];

// Context State Variables
let aioUsername = '';
let aioKey = '';

// Persistent DOM Handles
const loader = document.getElementById('loader');
const toastContainer = document.getElementById('toast-container');
const authSection = document.getElementById('auth-section');
const dashboardSection = document.getElementById('dashboard-section');
const loginForm = document.getElementById('login-form');
const logoutBtn = document.getElementById('logout-btn');
const lightsGrid = document.getElementById('lights-grid');

// --- Initialization Hooks ---
document.addEventListener('DOMContentLoaded', () => {
    buildLightsUI();  // Produce Cards via JS instead of repeating HTML
    checkExistingLogin(); // Evaluate localStorage
    
    loginForm.addEventListener('submit', handleLogin);
    logoutBtn.addEventListener('click', handleLogout);
});

// --- User Experience (UX) Helpers ---
function showLoader() { loader.classList.remove('hidden'); }
function hideLoader() { loader.classList.add('hidden'); }

function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    // Cleanup Element later
    setTimeout(() => { if(toastContainer.contains(toast)) toast.remove(); }, 3000);
}

// --- Dynamic Interface Population ---
function buildLightsUI() {
    lightsGrid.innerHTML = ''; // Start clean
    
    // Inject the HTML strictly programmatically so if you add a 'light5', you just extend `lightsArray`
    lightsArray.forEach(light => {
        const cardHTML = `
            <div class="card glass light-card" id="card-${light.id}">
                <div class="light-header">
                    <span class="light-title">${light.name}</span>
                    <span class="status-indicator"></span>
                </div>
                
                <label class="big-toggle">
                    <input type="checkbox" id="toggle-${light.id}" data-feed="${light.id}">
                    <div class="big-slider">
                        <span class="toggle-text-on">ON</span>
                        <span class="toggle-text-off">OFF</span>
                    </div>
                </label>

                <div class="live-status-text" id="status-${light.id}">STATUS: OFF</div>
            </div>
        `;
        lightsGrid.insertAdjacentHTML('beforeend', cardHTML);
    });

    // Mount Event Listeners cleanly to newly injected elements
    lightsArray.forEach(light => {
        const toggle = document.getElementById(`toggle-${light.id}`);
        toggle.addEventListener('change', (e) => {
            const stateValue = e.target.checked ? "1" : "0";
            controlLight(light.id, stateValue);
        });
    });
}

// --- API Service Models ---

/**
 * Ensures key structure works for Adafruit via a preliminary hit
 */
async function validateCredentials(username, key) {
    try {
        const response = await fetch(`${ADAFRUIT_BASE_URL}/${username}/feeds`, {
            headers: { 'X-AIO-Key': key } // Validate specific username + key pairs
        });
        return response.ok;
    } catch {
        return false;
    }
}

/**
 * GET current state dynamically from respective feeds natively
 * Returns values as strings like "1" or "0"
 */
async function getLightStatus(feedName) {
    const url = `${ADAFRUIT_BASE_URL}/${aioUsername}/feeds/${feedName}/data/last`;
    const response = await fetch(url, {
        headers: { 'X-AIO-Key': aioKey }
    });

    if (response.status === 404) return "0"; // Safegaurd initial missing feed states
    if (!response.ok) throw new Error(`Status Fetch Failure: ${feedName}`);
    
    const data = await response.json();
    return data.value;
}

/**
 * Pushes POST payloads to individual adafruit IO properties dynamically
 */
async function controlLight(feedName, state) {
    showLoader();
    const url = `${ADAFRUIT_BASE_URL}/${aioUsername}/feeds/${feedName}/data`;
    
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'X-AIO-Key': aioKey,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ value: String(state) })
        });
        
        if (!response.ok) throw new Error(`API Error: ${response.status}`);
        
        // Optimistic UI updates (Success only)
        updateLightUI(feedName, state === "1");
        showToast(`${feedName.toUpperCase()} turned ${state === "1" ? "ON" : "OFF"}`);
    } catch (error) {
        console.error(error);
        showToast(`Failed to establish control on ${feedName}`, 'error');
        // If a request fails, we re-fetch everything from Adafruit to correct local states.
        syncAllLights(); 
    } finally {
        hideLoader();
    }
}

// --- Interface State Binding ---

/**
 * Applies direct visual cues directly on top of specific card components
 */
function updateLightUI(feedName, isOn) {
    const card = document.getElementById(`card-${feedName}`);
    const toggle = document.getElementById(`toggle-${feedName}`);
    const statusText = document.getElementById(`status-${feedName}`);

    if (!card || !toggle || !statusText) return;

    toggle.checked = isOn;
    
    if (isOn) {
        card.classList.add('on');
        statusText.textContent = 'STATUS: ON';
    } else {
        card.classList.remove('on');
        statusText.textContent = 'STATUS: OFF';
    }
}

/**
 * High-speed parallel-fetching algorithm to get ALL feeds asynchronously at load 
 */
async function syncAllLights() {
    showLoader();
    try {
        // Creates Array of unfulfilled promises resolving simultaneously on network stack
        const promises = lightsArray.map(light => getLightStatus(light.id));
        const statuses = await Promise.all(promises);
        
        // Process mapping 1-to-1 against returns array
        lightsArray.forEach((light, index) => {
            const isOn = statuses[index] === "1";
            updateLightUI(light.id, isOn);
        });
    } catch (error) {
        console.error("Sync stack trace:", error);
        showToast("Error synthesizing feeds from Adafruit IO", "error");
    } finally {
        hideLoader();
    }
}

// --- Navigation Controller ---
function switchToDashboard(username) {
    authSection.classList.add('hidden');
    dashboardSection.classList.remove('hidden');
    document.getElementById('display-user').textContent = username;
    document.body.style.alignItems = 'flex-start'; // Accommodate Grid overflowing bounds
    
    syncAllLights();
}

// --- Standard Auth Routing Behaviors ---
function checkExistingLogin() {
    const savedUser = localStorage.getItem('aio_username');
    const savedKey = localStorage.getItem('aio_key');
    
    if (savedUser && savedKey) {
        aioUsername = savedUser;
        aioKey = savedKey;
        switchToDashboard(aioUsername);
    }
}

async function handleLogin(e) {
    e.preventDefault();
    const userIn = document.getElementById('username').value.trim();
    const keyIn = document.getElementById('api-key').value.trim();
    
    if (!userIn || !keyIn) return showToast('Please enter both parameters', 'error');

    showLoader();
    const isValid = await validateCredentials(userIn, keyIn);
    hideLoader();

    if (isValid) {
        aioUsername = userIn;
        aioKey = keyIn;
        localStorage.setItem('aio_username', aioUsername);
        localStorage.setItem('aio_key', aioKey);
        
        showToast('Connected Succesfully!');
        switchToDashboard(aioUsername);
    } else {
        showToast('Adafruit Authorization Failed. Check API Key.', 'error');
    }
}

function handleLogout() {
    localStorage.removeItem('aio_username');
    localStorage.removeItem('aio_key');
    aioUsername = '';
    aioKey = '';
    
    // Reverse State
    authSection.classList.remove('hidden');
    dashboardSection.classList.add('hidden');
    document.body.style.alignItems = 'center'; 
    showToast('Securely Logged Out');
}
