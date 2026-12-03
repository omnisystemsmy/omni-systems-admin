import React from 'react';
import { createRoot } from 'react-dom/client';
import AdminApp from './admin/AdminApp.jsx';
import './styles/site.css';

createRoot(document.getElementById('root')).render(<AdminApp />);
