import { useARSupport } from '../../ar/support';
import { BRAND } from '../../config/brand';
import { Link } from '../../router';
import { useDocumentTitle } from '../hooks';

const MODE_LABEL = {
  webxr: 'Live AR in the browser (WebXR)',
  quicklook: 'Apple AR Quick Look',
  sceneviewer: 'Google Scene Viewer',
  none: 'No AR camera on this device: use the QR code to open a product on your phone',
} as const;

export default function AboutPage() {
  const support = useARSupport();
  useDocumentTitle(`How it works · ${BRAND.name}`);
  return (
    <div className="container page">
      <h1>How “View in your room” works</h1>
      <p className="page__lead">
        Your phone camera finds the floor, works out how far away it is, and draws the furniture into the live picture at exactly
        its real-world size. Nothing to install: it runs in the phone’s browser.
      </p>

      <div className="prose">
        <h2>1. Pick a piece and its options</h2>
        <p>
          Every product has a 3D model built to the millimetre. Made-to-measure pieces (sofas, beds, tables, rugs, shelving) rebuild
          their 3D model whenever you change the size, layout or fabric. What you place in AR is the exact configuration you would order.
        </p>

        <h2>2. Point at the floor</h2>
        <p>
          Tap <strong>View in your room</strong>, allow the camera, and move the phone slowly so it can see the floor. A ring appears
          where the floor is detected. Mirrors and wall art look for a wall instead. Good light and a floor with some texture help. A
          plain white floor or a dark room makes detection slower.
        </p>

        <h2>3. Place it and walk around it</h2>
        <ul>
          <li>Tap to place. Drag with one finger to slide it across the floor, twist with two fingers to turn it.</li>
          <li>Walk around it, crouch to sofa height, and check the walkway with the built-in tape measure.</li>
          <li>Add more pieces to see how a sofa, coffee table and rug work together.</li>
        </ul>

        <h2>True size, guaranteed</h2>
        <p>
          Pinch-to-resize is switched off on purpose. AR viewers normally let you scale objects, which is fun but makes a sofa
          meaningless for measuring. Here everything is locked at 100%, and the real dimensions are drawn on the model, so what you
          see is what will arrive. Scale accuracy depends on the phone’s tracking, which is typically within 1–3% once the floor has
          been found.
        </p>

        <h2>Which phones work?</h2>
        <table className="support-table">
          <thead>
            <tr>
              <th scope="col">Device</th>
              <th scope="col">How AR opens</th>
              <th scope="col">What you can do</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Android with Chrome (ARCore phones, most from 2019 on)</td>
              <td>Live AR inside this page (WebXR)</td>
              <td>Place several pieces, move, turn, copy, measure, dimension guides, real-light shading</td>
            </tr>
            <tr>
              <td>iPhone / iPad (iOS 12+, Safari or Chrome)</td>
              <td>Apple AR Quick Look</td>
              <td>Place, move, turn; size locked at 100%; buy button in the AR view</td>
            </tr>
            <tr>
              <td>Other Android phones</td>
              <td>Google Scene Viewer</td>
              <td>Place, move, turn the catalogue models</td>
            </tr>
            <tr>
              <td>Laptop / desktop</td>
              <td>QR code to continue on your phone</td>
              <td>Full 3D viewer with dimensions and a 175 cm person for scale</td>
            </tr>
          </tbody>
        </table>
        <p className="tip" style={{ marginTop: 10 }}>
          This device: <strong>{support ? MODE_LABEL[support.mode] : 'checking…'}</strong>
        </p>

        <h2>Add your own furniture</h2>
        <p>
          The <Link to="/studio">Studio</Link> turns any 3D model (GLB or glTF, from a 3D scanning app, a designer, or a
          photo-to-3D service) into an AR-ready product. You enter one real measurement and the Studio scales the whole model to
          true size.
        </p>

        <h2>Privacy</h2>
        <p>
          The camera feed is processed on your phone by the operating system’s AR engine. It is never uploaded. Saved items and Studio
          products are stored only in this browser.
        </p>
      </div>
    </div>
  );
}
