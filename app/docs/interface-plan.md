# NAVI interface plan

The [visitor app](https://sayanjeet-s211.github.io/navivit/app/) helps a visitor choose a start, preview a walk or arrange a simulated parcel pickup. The [operator console](https://sayanjeet-s211.github.io/navivit/app/operator.html) puts requests, pad readiness and the campus map in one view.

## Design decisions

| Problem in the previous interface | Implemented change | How to check it |
| --- | --- | --- |
| Satellite tiles could fail, leaving visitors with unlabelled markers. | The default campus map draws the project's paths and entrance labels. Labels adapt to zoom and available space. Satellite and street views remain optional. | Open the app once online, then reload offline. Zoom in and select a landmark. |
| Visitors arriving at Main Gate had to find it in a long list. | A Main Gate shortcut leads straight to the directory. Visitors can also search, use location or pin a start. | Select Main Gate and sort destinations by proximity. The list shows straight-line distance. The preview calculates the walking route. |
| People know the campus by its nicknames. | Search recognises AB1, MG Auditorium and similar terms in both apps. Two recently saved places can appear beside the Main Gate shortcut. | Search for AB1, save it as a favourite and return to the start. |
| A phone's order panel covered much of the map. | Expand the map to choose a location. The pickup selector stays visible at the top of the order form, with a fixed weight summary above the order button. | Choose Academic Block 1, clear the parcel and add a first-aid pouch. The box and pouch weigh 230 g in the demo. A second pouch would exceed the limit. |
| A guide request could appear below 45 pad cards. | Requests come first. The operator sees pending decisions and can open telemetry on demand. Search, status and crew filters narrow the pad list. | Turn off auto-approval and request a guide. Open session details and check that the next update leaves them open. |
| With no linked visitor tab, controls looked usable but did nothing. | The console shows campus information and a link to start a demo. It enables dispatch controls only after receiving data. | Close the visitor tab and watch the console switch back to its waiting state. |

Both screens share the NAVI rotor mark and a charcoal and green campus map. Mint identifies available actions. Amber flags pending decisions. Text and icons also identify each state. The visitor app retains daylight mode. Both screens respect reduced-motion preferences.

## Project guide walkthrough

1. Open the visitor app and use **Operator console** to open the paired tab in the same browser. On a laptop, arrange the two tabs side by side.
2. In the console, wait for **Visitor app linked** and switch **Auto-approve** off.
3. In the visitor app, select **NAVI Drop** and choose **Academic Block 1**. Adjust the parcel, check the weight and select **Place order**.
4. On the console, review the waiting order, select **Approve flight** and follow its path from Central Pad.
5. When the simulated drone lands, press and hold **Hold to open the box** in the visitor app. Show the return flight and the completed order in **Past orders**.
6. For a navigation example, go back to the visitor guide. Select **Main Gate**, choose **Gazebo** and compare the guided route with walking directions.

The public demo simulates flights and approvals in the browser. Pad sites are proposals pending inspection. The 500 m limit applies to distance along the campus path. The 300 g limit includes the 80 g box.
