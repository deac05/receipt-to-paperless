import { detectReceipt } from './crop.js';
import { rectify } from './geometry.js';

self.onmessage = ({data}) => {
  try {
    if (data.type === 'detect') {
      self.postMessage({id:data.id, points:detectReceipt(data.pixels, data.width, data.height)});
    } else {
      const pixels=rectify(data);
      self.postMessage({id:data.id, pixels}, [pixels.buffer]);
    }
  } catch {
    self.postMessage({id:data.id, error:true});
  }
};
