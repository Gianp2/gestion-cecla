import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Configuración de la aplicación web de Firebase proporcionada para CECLA Gestión.
// La apiKey de Firebase Web identifica el proyecto; los permisos se protegen con Auth y Rules.
const firebaseConfig = {
  apiKey: 'AIzaSyB3wGCEvMvn0IWHtuUIvtyeCq2Sr2IEJ_w',
  authDomain: 'gestioncecla-5c5af.firebaseapp.com',
  projectId: 'gestioncecla-5c5af',
  storageBucket: 'gestioncecla-5c5af.firebasestorage.app',
  messagingSenderId: '445885818432',
  appId: '1:445885818432:web:b3f03b3409785612f7a1a5',
  measurementId: 'G-DN8M32P51B',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const firestore = getFirestore(app);
