import * as xb from 'xrblocks';
import {SanctuaryApp} from './SanctuaryApp.ts';

document.addEventListener('DOMContentLoaded', () => {
  const options = new xb.Options();
  options.enableXRTransitions();
  options.setAppTitle('마음쉼터 XR');
  options.setAppDescription(
    '숲 자연소리·바다 파도소리 치유 공간과 연꽃 호흡 명상, 따뜻한 AI 심리 상담(109)'
  );
  options.xrButton.showEnterSimulatorButton = true;

  xb.add(new SanctuaryApp());
  void xb.init(options);
});
