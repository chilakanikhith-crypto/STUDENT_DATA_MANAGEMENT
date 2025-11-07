// Firebase Configuration and Setup
// Firebase will be initialized here with Firestore for cloud storage

// Initialize Firebase with your config (you'll need to add your Firebase project credentials)
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// Initialize Firebase (commented out until credentials are added)
// firebase.initializeApp(firebaseConfig);

// Firestore database reference
let db = null;
let auth = null;

// Check if Firebase is available
function isFirebaseAvailable() {
  return typeof firebase !== 'undefined' && firebase.apps.length > 0;
}

// Initialize Firestore
function initFirestore() {
  if (!isFirebaseAvailable()) {
    console.log('Firebase not available, using localStorage fallback');
    return false;
  }
  
  try {
    db = firebase.firestore();
    auth = firebase.auth();
    return true;
  } catch (error) {
    console.error('Firebase initialization error:', error);
    return false;
  }
}

// Sync data between localStorage and Firestore
async function syncToFirestore(collection, docId, data) {
  if (!isFirebaseAvailable()) {
    // Fallback to localStorage
    localStorage.setItem(collection, JSON.stringify(data));
    return true;
  }
  
  try {
    await db.collection(collection).doc(docId).set(data);
    return true;
  } catch (error) {
    console.error('Firestore sync error:', error);
    return false;
  }
}

// Read data from Firestore with localStorage fallback
async function readFromFirestore(collection, docId) {
  if (!isFirebaseAvailable()) {
    const data = localStorage.getItem(collection);
    return data ? JSON.parse(data) : null;
  }
  
  try {
    const doc = await db.collection(collection).doc(docId).get();
    return doc.exists ? doc.data() : null;
  } catch (error) {
    console.error('Firestore read error:', error);
    const data = localStorage.getItem(collection);
    return data ? JSON.parse(data) : null;
  }
}

// Upload file to Firebase Storage
async function uploadFileToStorage(file, path) {
  if (!isFirebaseAvailable()) {
    // Simulate file upload
    return {
      url: 'simulated://url',
      path: path,
      size: file.size,
      type: file.type
    };
  }
  
  try {
    const storageRef = firebase.storage().ref().child(path);
    const snapshot = await storageRef.put(file);
    const url = await snapshot.ref.getDownloadURL();
    return {
      url: url,
      path: path,
      size: file.size,
      type: file.type
    };
  } catch (error) {
    console.error('File upload error:', error);
    return null;
  }
}

// Initialize on page load
if (typeof window !== 'undefined') {
  initFirestore();
}


