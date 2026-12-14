// Only compiled for the revised Portunus scan. Work on the original
// photograph in sRGB, before lighting. Pale spots and orange spines stay.
export const swimmerColor=`
  uniform bool vividBlue;
  varying float plate;
  vec3 blueSwimmer(vec3 rgb) {
    float l=dot(rgb,vec3(.299,.587,.114));
    float highlight=smoothstep(.48,.77,l);
    float rust=smoothstep(.10,.25,rgb.r-rgb.g);
    float blue=smoothstep(.01,.15,rgb.b-rgb.r);
    float mask=smoothstep(.045,.22,l)*(1.-highlight)*(1.-rust);
    bool shell=plate<25.5;
    bool arm=plate>57.5;
    bool paddle=!shell&&!arm&&mod(plate-26.,16.)>11.5;
    float amount=shell ? .80 : arm ? .68 : paddle ? .73 : .36;
    vec3 hue=shell?vec3(.53,1.09,1.56):arm?vec3(.41,.99,1.85):vec3(.32,1.12,1.73);
    vec3 tint=l*hue+.23*(rgb-vec3(l));
    return mix(rgb,tint,mask*(amount+blue*.16));
  }
`;
