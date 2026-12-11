/** @jest-environment node */
import {attachExtensionTopSites} from '../main/extensionTopSites';
import {getBrowsingHistory} from '../main/history';
jest.mock('../main/history',()=>({getBrowsingHistory:jest.fn()}));
it('ranks real profile history, excludes other profiles and reads only on request',()=>{
 (getBrowsingHistory as jest.Mock).mockReturnValue([
 {profile:'one',url:'https://example.test/one',title:'Old',visitedAt:1},
 {profile:'one',url:'https://example.test/two',title:'New',visitedAt:3},
 {profile:'one',url:'https://second.test/',title:'Second',visitedAt:4},
 {profile:'two',url:'https://private.test/',title:'Private',visitedAt:5},
 {profile:'one',url:'file:///private',title:'File',visitedAt:6},
 ]);
 const handle=jest.fn();attachExtensionTopSites({ctx:{router:{apiHandler:()=>handle}}} as any,'one');
 expect(getBrowsingHistory).not.toHaveBeenCalled();
 expect(handle.mock.calls[0][2]).toEqual({permission:'topSites'});
 expect(handle.mock.calls[0][1]()).toEqual([{url:'https://example.test/',title:'New'},{url:'https://second.test/',title:'Second'}]);
 (getBrowsingHistory as jest.Mock).mockReturnValue([]);expect(handle.mock.calls[0][1]()).toEqual([]);
});
