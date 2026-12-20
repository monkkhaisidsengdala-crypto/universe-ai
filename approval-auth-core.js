// Approval reviewer authentication: require a high-entropy configured bearer token.
export function isAuthorizedApprovalReviewer(authorizationHeader, configuredToken) {
  if(typeof configuredToken!=="string"||configuredToken.length<32)return false;
  if(typeof authorizationHeader!=="string")return false;
  const prefix="Bearer ";
  if(!authorizationHeader.startsWith(prefix))return false;
  const supplied=authorizationHeader.slice(prefix.length);
  if(supplied.length!==configuredToken.length)return false;
  let difference=0;
  for(let i=0;i<configuredToken.length;i++)
    difference|=supplied.charCodeAt(i)^configuredToken.charCodeAt(i);
  return difference===0;
}
