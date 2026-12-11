import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

/**
 * Opens a web page an answer cites: in a new browser tab on the web, so the chat stays where it is, and in the in-app
 * browser on phones, which shows the page's address. Only web pages (http or https) open.
 */
export function openWebPage(url: string) {
  if (!/^https?:\/\/[^\s]+$/i.test(url)) return;
  if (Platform.OS === 'web') {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  void WebBrowser.openBrowserAsync(url).catch(() => undefined);
}
