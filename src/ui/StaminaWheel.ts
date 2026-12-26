import * as THREE from 'three';

export class StaminaWheel {
  private readonly container: HTMLDivElement;
  private readonly fillCircle: SVGCircleElement;
  private readonly radius = 20;
  private readonly circumference: number;
  private fadeTimer = 0;

  private readonly worldAnchor = new THREE.Vector3();

  constructor(rootElement: HTMLElement) {
    this.circumference = 2 * Math.PI * this.radius;

    this.container = document.createElement('div');
    this.container.style.position = 'absolute';
    this.container.style.width = '54px';
    this.container.style.height = '54px';
    this.container.style.transform = 'translate(-50%, -50%)';
    this.container.style.opacity = '0';
    this.container.style.transition = 'opacity 0.2s ease';

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 54 54');
    svg.setAttribute('width', '54');
    svg.setAttribute('height', '54');

    const bgCircle = document.createElementNS(svgNS, 'circle');
    bgCircle.setAttribute('cx', '27');
    bgCircle.setAttribute('cy', '27');
    bgCircle.setAttribute('r', String(this.radius));
    bgCircle.setAttribute('fill', 'rgba(12, 16, 28, 0.45)');
    bgCircle.setAttribute('stroke', 'rgba(255, 255, 255, 0.22)');
    bgCircle.setAttribute('stroke-width', '5.5');

    this.fillCircle = document.createElementNS(svgNS, 'circle');
    this.fillCircle.setAttribute('cx', '27');
    this.fillCircle.setAttribute('cy', '27');
    this.fillCircle.setAttribute('r', String(this.radius));
    this.fillCircle.setAttribute('fill', 'none');
    this.fillCircle.setAttribute('stroke', '#ffe26a');
    this.fillCircle.setAttribute('stroke-width', '5.5');
    this.fillCircle.setAttribute('stroke-linecap', 'round');
    this.fillCircle.setAttribute(
      'stroke-dasharray',
      `${this.circumference} ${this.circumference}`,
    );
    this.fillCircle.setAttribute('transform', 'rotate(-90 27 27)');

    const innerRing = document.createElementNS(svgNS, 'circle');
    innerRing.setAttribute('cx', '27');
    innerRing.setAttribute('cy', '27');
    innerRing.setAttribute('r', '14.5');
    innerRing.setAttribute('fill', 'none');
    innerRing.setAttribute('stroke', 'rgba(255, 255, 255, 0.22)');
    innerRing.setAttribute('stroke-width', '1');

    svg.append(bgCircle, this.fillCircle, innerRing);
    this.container.appendChild(svg);
    rootElement.appendChild(this.container);
  }

  update(
    dt: number,
    stamina: number,
    maxStamina: number,
    exhausted: boolean,
    playerWorldPos: THREE.Vector3,
    camera: THREE.Camera,
  ): void {
    const ratio = THREE.MathUtils.clamp(stamina / maxStamina, 0, 1);

    if (ratio < 0.995 || exhausted) {
      this.fadeTimer = 0.85;
    } else {
      this.fadeTimer = Math.max(0, this.fadeTimer - dt);
    }

    const visible = this.fadeTimer > 0;
    this.container.style.opacity = visible ? '1' : '0';
    if (!visible) return;

    this.worldAnchor.set(playerWorldPos.x, playerWorldPos.y + 1.38, playerWorldPos.z);
    this.worldAnchor.project(camera);

    if (this.worldAnchor.z > 1) {
      this.container.style.opacity = '0';
      return;
    }

    const screenX = (this.worldAnchor.x * 0.5 + 0.5) * window.innerWidth + 52;
    const screenY = (-this.worldAnchor.y * 0.5 + 0.5) * window.innerHeight - 10;
    this.container.style.left = `${screenX}px`;
    this.container.style.top = `${screenY}px`;

    const offset = this.circumference * (1 - ratio);
    this.fillCircle.setAttribute('stroke-dashoffset', offset.toFixed(2));

    if (exhausted || ratio < 0.22) {
      this.fillCircle.setAttribute('stroke', '#ff574d');
    } else if (ratio < 0.5) {
      this.fillCircle.setAttribute('stroke', '#ffb84d');
    } else {
      this.fillCircle.setAttribute('stroke', '#f5e169');
    }
  }

  dispose(): void {
    this.container.remove();
  }
}
