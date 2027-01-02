import { access, mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Fetch unmodified files from Fontshare. Its license permits self-hosting for the app but does
// not permit redistributing the font files in this repository.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'fonts');
const fonts = {
  400: 'https://cdn.fontshare.com/wf/DGL7AR63QELJFTOEASXHFYM5NAKYODNK/GYJUWP667LEHZ5W2WM5CQDIWDFJX2DFY/DLLWXFUYSJGEWBBZLWVRWRKWK2K5HHIO.woff2',
  500: 'https://cdn.fontshare.com/wf/B6GES4QEPQGIH3SIMVROZEJB5KYRDOOZ/I2VUBXIRIDGSQRZKEUK2BCQFVFGY23IU/GYEHMKM4WLQ6PSICX7BGETP2NBT6NI6Z.woff2',
  700: 'https://cdn.fontshare.com/wf/LJ2MIWBZLOP5ROTPIATJWJHTCINMBNEE/S7KFQDT7WDO3EXV2IMELFT6AAOX24DTM/A3D35MFKWQ3EIKAD2QI6LGKQ7ZD2BKN5.woff2',
};

await mkdir(root, { recursive: true });
await Promise.all(
  Object.entries(fonts).map(async ([weight, url]) => {
    const path = join(root, `bespoke-serif-${weight}.woff2`);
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
    console.log(`Downloaded Bespoke Serif ${weight} from Fontshare`);
  }),
);
