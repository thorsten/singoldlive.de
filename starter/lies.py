import xml.etree.ElementTree as ET,math,pickle
LA,LO=48.1785,10.7625;kx=111320*math.cos(math.radians(LA));ky=110574
N={};NT={};W=[];R=[]
for e in ET.parse('/mnt/user-data/uploads/82d2745e-map.osm').getroot():
    t={x.get('k'):x.get('v') for x in e.findall('tag')}
    if e.tag=='node':
        N[e.get('id')]=((float(e.get('lon'))-LO)*kx,(LA-float(e.get('lat')))*ky)
        if t:NT[e.get('id')]=t
    elif e.tag=='way':W.append((e.get('id'),[n.get('ref') for n in e.findall('nd')],t))
    elif e.tag=='relation':R.append((e.get('id'),[(m.get('type'),m.get('ref'),m.get('role')) for m in e.findall('member')],t))
pickle.dump((N,NT,W,R),open('osm.pkl','wb'))
