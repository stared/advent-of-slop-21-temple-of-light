// The same cut stone and metalwork recur throughout the building. Texture
// coordinates and the relief in this file are in metres, including the
// small recess at a mortar joint. The grain field is shared with the air.
export const finishes = `
float fleck(vec2 s){
  return texture2D(grain,s/512.).r-.5;
}
float strata(vec2 s){
  vec2 f=fract(s);
  vec2 uv=floor(s)+f*f*(3.-2.*f)+.5;
  return textureGrad(grain,uv/512.,dFdx(s)/512.,dFdy(s)/512.).r-.5;
}
struct Finish{
  vec3 colour;
  float height;
  float roughness;
  float grout;
};

// Invert the local screen-to-surface Jacobian. Using position derivatives
// keeps the bump height consistent on the vaults as well as on planar slabs.
vec3 relief(vec3 pos,vec3 normal,float height){
  vec3 a=dFdx(pos),b=dFdy(pos);
  vec3 left=cross(b,normal),right=cross(normal,a);
  float area=dot(a,left);
  vec3 slope=sign(area)*(dFdx(height)*left+dFdy(height)*right)/max(1.e-10,abs(area));
  return normalize(normal-slope*min(1.,.315/max(.001,length(slope))));
}

Finish limestone(vec2 uv,vec2 size,float polished,float joints){
  vec2 block=floor(uv/size);
  vec2 local=fract(uv/size)*size;
  float stone=strata(block*13.+.231);
  vec2 course=uv+block*vec2(13.458,5.742)*joints;
  vec2 a=mat2(.989,.148,-.148,.989)*course;
  float large=strata(a*vec2(.51,.91));
  float silt=strata(a*vec2(1.7,5.3)+large*.63);
  float ripple=strata(a*vec2(4.5,15.2)+silt*.55);
  float particles=fleck(a*32.);
  float grit=fleck(uv*109.);
  float sand=fleck(uv*303.);
  float pore=smoothstep(.23,.44,grit+particles*.21);
  float band=a.y+.116*large+.042*silt+.014*ripple;
  float line=strata(vec2(a.x*1.95,band*21.));
  float crack=abs(large+.33*silt+.134*ripple+.044*particles+.016*grit-.085);
  float width=max(.0004,length(fwidth(uv)));
  float vein=(1.-smoothstep(.0,.009+width*.29,crack))*min(1.,.039/width);
  float chalk=1.-smoothstep(.004,.051+width*.29,crack);
  float calcite=smoothstep(-.05,.41,silt+.34*ripple+.14*line);
  float chips=smoothstep(.12,.48,particles+grit*.54)*.0029;
  vec2 edge=min(local,size-local);
  float dist=min(edge.x,edge.y)-chips;
  // Pixel coverage keeps distant joints fine even at grazing incidence.
  float filterWidth=max(.00016,mix(fwidth(uv.y),fwidth(uv.x),step(edge.x,edge.y)));
  float mortar=joints*(1.-smoothstep(.001,.0035+filterWidth*.71,dist))*min(1.,.007/filterWidth);
  float lip=joints*(1.-smoothstep(.0025,.0095+filterWidth*.64,dist))*min(1.,.021/filterWidth);
  float broad=stone*.19*joints+large*.32+silt*.14+ripple*.12+line*.11;
  float detail=particles*.19+grit*.25+sand*.31-pore*.39;
  float cut=1.-.75*mortar-.12*lip;
  vec3 tint=vec3(1.,.988,.955)+vec3(.11,.087,.047)*calcite
             +vec3(.088,.121,.133)*chalk-vec3(.14,.11,.08)*vein;
  float h=(.0013*large+.00042*silt+.00022*ripple+.00014*line+.00038*particles
          +.00024*grit+.000126*sand-.00046*pore-.00014*vein)*(1.-.69*polished);
  h-=.0034*lip+.001*mortar;
  float roughness=clamp(.65-.34*polished+.13*large+.16*silt+.07*grit+.23*lip,.19,.93);
  return Finish(tint*cut*max(.12,1.+broad+detail*(1.-.2*polished)),h,roughness,max(mortar,lip*.6));
}

// Brushed edges and a thin mottled oxide. Patina favours recesses while
// polished tool marks read as narrow highlights near the grazing angle.
Finish bronze(vec2 uv){
  float brush=fleck(uv*vec2(8.,610.))+.65*fleck(uv*vec2(2.,176.));
  float age=strata(uv*1.84)+.51*strata(uv*10.)+.27*fleck(uv*48.);
  float oxide=smoothstep(.15,.55,age+.07*brush);
  vec3 tint=mix(vec3(1.),vec3(.19,.62,.73),oxide*.72);
  return Finish(tint*(.94+.23*brush-.21*age),brush*.000045+oxide*.00013,.29+.3*oxide+.1*brush,0.);
}

float glossLobe(vec3 n,vec3 v,vec3 light,float roughness){
  float nl=max(0.,dot(n,light));
  float nv=max(.005,dot(n,v));
  vec3 halfVector=normalize(light+v);
  float nh=max(0.,dot(n,halfVector));
  float a=roughness*roughness;
  float d=nh*nh*(a*a-1.)+1.;
  float distribution=a*a/max(.000001,3.14159265*d*d);
  float mask=nl*sqrt(nv*nv*(1.-a*a)+a*a)+nv*sqrt(nl*nl*(1.-a*a)+a*a);
  return distribution*.5*nl/max(.0001,mask);
}
`;
