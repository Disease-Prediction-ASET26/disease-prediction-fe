import { access, mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Fetch unmodified files from Fontshare. Its license permits self-hosting for the app but does
// not permit redistributing the font files in this repository.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'fonts');
const fonts = {
  400: 'https://cdn.fontshare.com/wf/H7RRPPQUKUZD2RCEKOG2EUWW2PMPGIYT/CUKSXG3REB7ZF4OU6YXUM2U3W5NYEU3I/CEHOWZ3P4TA7OGFSEAUC7EPX7SYRE24V.woff2',
  500: 'https://cdn.fontshare.com/wf/PNZYLAZIWZGWSDKVWN7N3EFNNI7IKEIS/76V4OFN3WI2NMZTXX5EY2GKDEZ6G4ACO/M6G3U44JEMF4HNADZG3WKRAKS2U5VMIO.woff2',
};

await mkdir(root, { recursive: true });
await Promise.all(
  Object.entries(fonts).map(async ([weight, url]) => {
    const path = join(root, `pally-${weight}.woff2`);
    if (
      await access(path).then(
        () => true,
        () => false,
      )
    )
      return;
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Fontshare returned ${response.status} for weight ${weight}`);
    const data = Buffer.from(await response.arrayBuffer());
    if (data.subarray(0, 4).toString() !== 'wOF2') {
      throw new Error(`Fontshare did not return a WOFF2 font for weight ${weight}`);
    }
    const temporary = `${path}.${process.pid}.tmp`;
    await writeFile(temporary, data);
    await rename(temporary, path);
    console.log(`Downloaded Pally ${weight} from Fontshare`);
  }),
);
