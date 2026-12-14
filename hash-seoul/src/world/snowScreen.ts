import * as THREE from 'three';

// One shallow panoramic texture. Only upload frames near the lower court.
export function snowScreen(){
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=192;
  const c=canvas.getContext('2d')!;
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.generateMipmaps=false;
  map.minFilter=THREE.LinearFilter;
  const material=new THREE.MeshBasicMaterial({map,toneMapped:false});
  const sky=c.createLinearGradient(0,0,0,192);
  sky.addColorStop(0,'#0a224c');sky.addColorStop(.63,'#2965a1');sky.addColorStop(1,'#87cdf2');
  const snow='#fffaff',fur='#efad67',ink='#301d31',gold='#ffe68c';
  function oval(x:number,y:number,w:number,h:number,color:string){
    c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  function spark(x:number,y:number,r:number){
    c.fillStyle=gold;c.beginPath();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,k=i%2?r*.21:r;
      c.lineTo(x+Math.sin(a)*k,y+Math.cos(a)*k*1.42);
    }
    c.closePath();c.fill();
  }
  function hamster(x:number,y:number,turn:number,coat:string){
    c.save();c.translate(x,y);c.rotate(turn);
    for(const side of [-1,1]){
      oval(side*29,-30,14,14,fur);oval(side*29,-30,8,8,'#ffada6');
    }
    oval(0,5,49,44,fur);oval(0,16,43,31,'#fff1d7');
    oval(0,31,42,13,coat);oval(22,40,9,16,coat);
    for(const side of [-1,1]){
      oval(side*18,-2,5,6,ink);oval(side*18-1,-4,1.8,2,snow);
      oval(side*31,8,8,5,'#ff9295');oval(side*29,25,8,7,'#ffedc7');
    }
    oval(0,5,4,3,ink);
    c.strokeStyle=ink;c.lineWidth=2.4;c.beginPath();c.arc(0,8,6,0,Math.PI);c.stroke();
    oval(0,-33,26,17,coat);oval(0,-26,30,6,snow);oval(10,-49,8,8,snow);
    c.restore();
  }
  let last=-Infinity;
  function draw(t:number){
    if(t>=last&&t-last<1/18)return;
    last=t;
    c.fillStyle=sky;c.fillRect(0,0,2048,192);
    for(let i=0;i<37;i++){
      const x=i*57,h=35+34*(1+Math.sin(i*7.45));
      c.fillStyle=i%2?'#165776':'#154368';
      for(let k=0;k<3;k++){
        const y=163-h+k*h*.224,w=h*(.22+k*.052);
        c.beginPath();c.moveTo(x,y);c.lineTo(x-w,y+h*.56);c.lineTo(x+w,y+h*.56);c.fill();
      }
    }
    for(let i=0;i<13;i++)oval(i*176,194,224,49+11*Math.sin(i*7),'#c2e7ff');
    for(let i=0;i<150;i++)oval((i*137.2+9*Math.sin(t+i))%2048,(i*37+t*(11+i%13))%192,1+i%3,1+i%3,snow);
    for(let i=0;i<38;i++)spark((i*233)%2048,12+(53*i)%119,2+5*(1+Math.sin(3*t+i)));
    c.textAlign='center';c.textBaseline='middle';c.font='900 88px "Malgun Gothic",sans-serif';
    c.strokeStyle='#10284c';c.lineWidth=10;c.lineJoin='round';
    c.shadowColor='#ffe297';c.shadowBlur=7+5*Math.sin(t*2.3);
    c.strokeText('메리 크리스마스',1024,91);
    c.fillStyle='#fff2bd';c.fillText('메리 크리스마스',1024,91);c.shadowBlur=0;
    for(let j=0;j<7;j++)spark(754+90*j,31+6*Math.sin(t+j),1+5*(1+Math.cos(3*t+j*1.7)));
    for(const [index,x] of [162,404,610,1438,1644,1886].entries()){
      const phase=t*.92+index*2.4,slide=Math.sin(phase),cx=x+slide*67;
      oval(cx,164,61,10,'#8fbfdc');
      hamster(cx,110-11*Math.abs(Math.cos(phase)),slide*1.66,index%2?'#dc2444':'#008568');
      for(let i=-2;i<=2;i++)oval(cx+20*i,161+5*Math.cos(i+t*3),18,8,snow);
    }
    for(let i=0;i<16;i++)oval(i*142,213,153,43+6*Math.cos(i*4),snow);
  }
  draw(0);
  return {material,update(t:number){
    const before=last;draw(t);if(last!==before)map.needsUpdate=true;
  }};
}
