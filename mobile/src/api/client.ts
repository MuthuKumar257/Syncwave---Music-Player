import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const DEFAULT_API_BASE_URL = 'https://syncwave-music-player.onrender.com';

const getBaseUrl = (): string => {
  return process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_API_BASE_URL;
};

let abortController = new AbortController();

export const cancelPendingUserRequests = () => {
  abortController.abort();
  abortController = new AbortController();
};

export const apiClient = axios.create({
  baseURL: getBaseUrl(),
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
});

apiClient.interceptors.request.use(async (config) => {
  if (!config.signal) {
    config.signal = abortController.signal;
  }
  try {
    const token = await AsyncStorage.getItem('syncwave_auth_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const userId = await AsyncStorage.getItem('syncwave_user_id');
    if (userId) {
      config.headers['X-User-Id'] = userId;
    }
    const prefsJson = await AsyncStorage.getItem('@syncwave_user_preferences_v1');
    if (prefsJson) {
      try {
        const prefs = JSON.parse(prefsJson);
        const langs = prefs.preferredLanguages || prefs.selectedLanguages;
        if (Array.isArray(langs) && langs.length > 0) {
          config.headers['X-User-Languages'] = langs.join(',');
        }
      } catch {}
    }
  } catch {}
  return config;
});
