import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Device } from '@capacitor/device';

const APP_FOLDER = 'StudioPipelineData';
const DATA_FILE = 'pipeline_data.json';
const SETTINGS_FILE = 'settings.json';

export interface StorageResult {
  value: string | null;
}

/**
 * Storage service that prioritizes Capacitor Filesystem (Downloads folder on Android)
 * with a fallback to localStorage for web preview.
 */
export const storage = {
  async get(key: string, isJson: boolean = false): Promise<StorageResult> {
    try {
      const info = await Device.getInfo();
      
      if (info.platform === 'android' || info.platform === 'ios') {
        const fileName = key === 'sp:data' ? DATA_FILE : `${key.replace(':', '_')}.json`;
        
        try {
          const result = await Filesystem.readFile({
            path: `${APP_FOLDER}/${fileName}`,
            directory: Directory.Documents, // On Android, Documents is accessible and safer than raw Downloads for app data
            encoding: Encoding.UTF8,
          });
          return { value: result.data as string };
        } catch (e) {
          console.log('File not found, checking localStorage fallback');
        }
      }
      
      // Fallback
      return { value: localStorage.getItem(key) };
    } catch (err) {
      console.error('Storage Get Error:', err);
      return { value: localStorage.getItem(key) };
    }
  },

  async set(key: string, value: string): Promise<void> {
    try {
      const info = await Device.getInfo();
      
      if (info.platform === 'android' || info.platform === 'ios') {
        const fileName = key === 'sp:data' ? DATA_FILE : `${key.replace(':', '_')}.json`;
        
        // Ensure directory exists
        try {
          await Filesystem.mkdir({
            path: APP_FOLDER,
            directory: Directory.Documents,
            recursive: true
          });
        } catch (e) {
          // Directory might already exist
        }

        await Filesystem.writeFile({
          path: `${APP_FOLDER}/${fileName}`,
          data: value,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
        });
      }
      
      // Always sync to localStorage as secondary backup/web support
      localStorage.setItem(key, value);
    } catch (err) {
      console.error('Storage Set Error:', err);
      localStorage.setItem(key, value);
    }
  }
};
